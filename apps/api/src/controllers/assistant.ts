import { after } from "next/server";
import { z } from "zod";
import { assistantAnswers as a, helperAnswer, part, type AssistantEvent } from "@alankara/shared/dto/assistant";
import { route } from "@/middleware/router";
import * as cards from "@/services/assistant/cards";
import * as chat from "@/services/assistant/chat";
import * as helper from "@/services/assistant/helper";
import * as v from "@/validators/assistant";
import { visitor } from "./checkout";

/** One line of JSON for every piece of the answer. When the reader goes away, the work stops and is still kept. */
function told(work: (tell: (e: AssistantEvent) => void) => Promise<void>, stop: AbortController) {
  const text = new TextEncoder();
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(out) {
      const finished = work((e) => {
        if (open) out.enqueue(text.encode(`${JSON.stringify(e)}\n`));
      })
        .catch((e) => console.error(JSON.stringify({ job: "assistant", error: (e as Error).message })))
        .finally(() => {
          if (open) out.close();
          open = false;
        });
      after(() => finished);
    },
    cancel() {
      open = false;
      stop.abort();
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
const list = [
  route(
    "GET",
    "/assistant",
    "staff",
    "What the assistant can do and what it used.",
    null,
    (c) => chat.overview(c.actor),
    {
      response: a["/assistant"],
    },
  ),
  route("POST", "/assistant/test", [], "Check the connection to the AI service.", null, (c) => chat.test(c.actor), {
    response: z.object({ ok: z.boolean(), message: z.string() }),
  }),
  route(
    "GET",
    "/assistant/conversations",
    "staff",
    "Your own conversations.",
    null,
    (c) => chat.conversations(c.actor),
    {
      response: a["/assistant/conversations"],
    },
  ),
  route("POST", "/assistant/conversations", "staff", "Start a conversation.", null, (c) => chat.create(c.actor)),
  route(
    "GET",
    "/assistant/conversations/:id",
    "staff",
    "One of your conversations.",
    null,
    (c) => chat.conversation(c.actor, c.params.id!),
    { response: a["/assistant/conversations/:id"] },
  ),
  route("DELETE", "/assistant/conversations/:id", "staff", "Clear a conversation.", null, (c) =>
    chat.forget(c.actor, c.params.id!),
  ),
  route(
    "POST",
    "/assistant/messages",
    "staff",
    "Ask something. Answers line by line while it is written.",
    v.question,
    async (c) => {
      const stop = new AbortController(),
        work = await chat.ask(c.actor, c.body, AbortSignal.any([c.request.signal, stop.signal]));
      return told(work, stop);
    },
    { file: true },
  ),
  route(
    "PUT",
    "/assistant/actions/:id",
    "staff",
    "Change values on a card before it is confirmed.",
    v.cardValues,
    (c) => cards.edit(c.actor, c.params.id!, c.body),
    { response: part },
  ),
  route(
    "POST",
    "/assistant/actions/:id/confirm",
    "staff",
    "Do what a card says, once.",
    v.confirmCard,
    (c) => cards.confirm(c.actor, c.params.id!, c.body),
    { response: part, flush: true },
  ),
  route(
    "POST",
    "/assistant/actions/:id/cancel",
    "staff",
    "Put a card away.",
    null,
    (c) => cards.cancel(c.actor, c.params.id!),
    { response: part },
  ),
  route(
    "POST",
    "/site/assistant",
    "public",
    "The helper of the website. It knows published content only.",
    v.helperQuestion,
    (c) => helper.help(c.body, visitor(c.request), c.request.signal),
    { response: helperAnswer },
  ),
];
export default list;
