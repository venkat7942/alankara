import Anthropic from "@anthropic-ai/sdk";
import { env, providerUrl } from "@/config/env";
import { AiError, type AiAdapter, type Answer, type Said, type Turn, type Usage } from "./types";

type Beta = Anthropic.Beta.Messages.BetaMessage;
let made: { key: string; client: Anthropic } | undefined;
function client() {
  const key = env().AI_API_KEY;
  if (!key) throw new AiError("not_set_up", "The assistant has no key yet.");
  if (made?.key !== key)
    made = {
      key,
      client: new Anthropic({
        apiKey: key,
        authToken: null,
        baseURL: env().AI_URL ?? providerUrl("ai", "https://api.anthropic.com"),
        maxRetries: 1,
        timeout: 90_000,
        logLevel: "off",
      }),
    };
  return made.client;
}
/** The provider's own message can repeat what was sent, so only the kind of problem is passed on. */
function problem(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.APIUserAbortError) return new AiError("stopped", "Stopped.");
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return new AiError("key", "The AI service did not accept the key. Check AI_API_KEY.");
  if (e instanceof Anthropic.NotFoundError)
    return new AiError("key", "The AI service does not know this model. Check AI_MODEL.");
  if (e instanceof Anthropic.RateLimitError)
    return new AiError("busy", "The AI service has no room right now. Try again in a minute.");
  if (e instanceof Anthropic.APIConnectionError)
    return new AiError("offline", "The AI service could not be reached. Try again in a minute.");
  if (e instanceof Anthropic.APIError)
    return e.status && e.status < 500
      ? new AiError(
          "bad_answer",
          "The AI service could not take this question. Start a new conversation and try again.",
        )
      : new AiError("offline", "The AI service has a problem right now. Try again in a minute.");
  return new AiError("bad_answer", "The answer of the AI service arrived incomplete. Try again.");
}
const isHaiku = (model: string) => model.includes("haiku");
/** Lets the service itself try another Claude model when one declines. Not offered for the Haiku models. */
const backup = (model: string): Pick<Anthropic.Beta.Messages.MessageCreateParamsStreaming, "betas" | "fallbacks"> =>
  isHaiku(model) ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
const usageOf = (m: Beta): Usage => ({
  input: m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0),
  output: m.usage.output_tokens,
});
const content = (t: Turn): Anthropic.Beta.Messages.BetaContentBlockParam[] =>
  (t.raw as Anthropic.Beta.Messages.BetaContentBlockParam[] | undefined) ??
  t.said.map((x) =>
    x.type === "text"
      ? { type: "text" as const, text: x.text }
      : x.type === "call"
        ? { type: "tool_use" as const, id: x.id, name: x.name, input: x.input ?? {} }
        : { type: "tool_result" as const, tool_use_id: x.id, content: x.text, is_error: x.failed ?? false },
  );
const isJson = (text = "{}") => {
  try {
    JSON.parse(text || "{}");
    return true;
  } catch {
    return false;
  }
};
const STOPS: Record<string, Answer["stop"]> = {
  end_turn: "end",
  stop_sequence: "end",
  tool_use: "calls",
  max_tokens: "cut",
  model_context_window_exceeded: "cut",
  refusal: "refused",
  pause_turn: "again",
};

export const anthropic: AiAdapter = {
  async ask({ system, tools, turns, signal, onText }) {
    const model = env().AI_MODEL;
    try {
      const stream = client().beta.messages.stream(
        {
          model,
          max_tokens: 8000,
          system,
          tools: tools.map((t) => ({
            name: t.name,
            description: t.about,
            input_schema: t.schema as Anthropic.Beta.Messages.BetaTool.InputSchema,
            eager_input_streaming: true,
          })),
          messages: turns.map((t) => ({ role: t.role, content: content(t) })),
          cache_control: { type: "ephemeral" },
          ...backup(model),
        },
        { signal },
      );
      if (onText) stream.on("text", (delta) => onText(delta));
      // The library repairs an input that was cut off. A repaired input is not what was meant, so it is noticed here.
      const inputs = new Map<number, string>();
      stream.on("streamEvent", (e) => {
        if (e.type === "content_block_delta" && e.delta.type === "input_json_delta")
          inputs.set(e.index, (inputs.get(e.index) ?? "") + e.delta.partial_json);
      });
      const m = await stream.finalMessage(),
        stop = STOPS[m.stop_reason ?? ""];
      if (!stop) throw new AiError("bad_answer", "The answer of the AI service arrived incomplete. Try again.");
      const said = m.content.flatMap((b, index): Said[] =>
        b.type === "text" && b.text
          ? [{ type: "text", text: b.text }]
          : b.type === "tool_use"
            ? [
                {
                  type: "call",
                  id: b.id,
                  name: b.name,
                  input: b.input,
                  whole:
                    stop === "calls" && typeof b.input === "object" && b.input !== null && isJson(inputs.get(index)),
                },
              ]
            : [],
      );
      return { turn: { role: "assistant", said, raw: m.content }, stop, usage: usageOf(m) };
    } catch (e) {
      throw problem(e);
    }
  },
  async read({ file, task, schema, signal }) {
    const model = env().AI_MODEL,
      data = file.body.toString("base64");
    try {
      const m = await client()
        .beta.messages.stream(
          {
            model,
            max_tokens: 16_000,
            messages: [
              {
                role: "user",
                content: [
                  file.mime === "application/pdf"
                    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
                    : {
                        type: "image",
                        source: {
                          type: "base64",
                          media_type: file.mime as "image/jpeg" | "image/png" | "image/webp",
                          data,
                        },
                      },
                  { type: "text", text: task },
                ],
              },
            ],
            output_config: { format: { type: "json_schema", schema: schema as Record<string, unknown> } },
            ...backup(model),
          },
          { signal },
        )
        .finalMessage();
      if (m.stop_reason === "refusal") throw new AiError("refused", "The AI service did not want to read this file.");
      if (m.stop_reason !== "end_turn") throw new AiError("bad_answer", "This file could not be read completely.");
      const text = m.content.flatMap((b) => (b.type === "text" ? b.text : [])).join("");
      return { value: JSON.parse(text), usage: usageOf(m) };
    } catch (e) {
      throw problem(e);
    }
  },
  async test() {
    const model = env().AI_MODEL;
    try {
      await client().messages.create({
        model,
        max_tokens: 1000,
        messages: [{ role: "user", content: "Answer with the word ready." }],
      });
    } catch (e) {
      throw problem(e);
    }
  },
};
