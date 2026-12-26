import { z } from "zod";
import { json, stamp } from "./rows";
import { siteCard } from "./site";
const s = z.string(),
  n = z.number(),
  b = z.boolean();
const pair = z.tuple([s, s]);
export const LEVELS = ["read", "draft", "change", "high"] as const;
export type Level = (typeof LEVELS)[number];
export const ACTION_STATES = ["proposed", "running", "done", "failed", "cancelled"] as const;
/**
 * The only things a conversation can show. The assistant chooses an action; our code makes the card. Nothing the model
 * writes is ever run or drawn as anything but plain text.
 */
export const part = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: s }),
  z.object({ kind: z.literal("file"), name: s }),
  z.object({
    kind: z.literal("table"),
    title: s,
    columns: z.array(z.object({ label: s, right: b.optional() })),
    rows: z.array(z.object({ href: s.optional(), photo: s.nullish(), cells: z.array(s), alert: b.optional() })),
    empty: s,
    more: z.object({ label: s, href: s }).optional(),
  }),
  z.object({
    kind: z.literal("facts"),
    title: s,
    rows: z.array(pair),
    href: s.optional(),
    status: z.object({ entity: s, value: s }).optional(),
  }),
  z.object({
    kind: z.literal("links"),
    links: z.array(z.object({ label: s, href: s })),
    /** The person asked for this page, so it opens as soon as the answer arrives. */
    open: b.optional(),
  }),
  z.object({ kind: z.literal("choices"), text: s, options: z.array(z.object({ label: s, say: s })) }),
  z.object({
    kind: z.literal("chart"),
    title: s,
    bars: z.array(z.object({ label: s, value: n, shown: s, href: s.optional() })),
  }),
  z.object({
    kind: z.literal("draft"),
    title: s,
    known: z.array(pair),
    missing: z.array(s),
    warnings: z.array(s),
    href: s,
  }),
  /** One question of a job that is done step by step. The answer is sent as the person's next words. */
  z.object({
    kind: z.literal("ask"),
    title: s,
    known: z.array(pair),
    text: s,
    input: z.enum(["text", "number", "money", "date", "pick"]),
    options: z.array(z.object({ label: s, say: s })),
    /** The word on the button that leaves this question out. */
    skip: s.nullable(),
    back: b,
    /** Why the last answer did not fit. */
    problem: s,
    /** The unfinished form that holds the same answers. */
    href: s.optional(),
  }),
  z.object({
    kind: z.literal("confirm"),
    id: s,
    title: s,
    level: z.enum(LEVELS),
    /** The word on the button, such as "Add supplier". */
    action: s,
    facts: z.array(pair),
    table: z.object({ columns: z.array(s), rows: z.array(z.array(s)) }).optional(),
    warnings: z.array(s),
    /** Fields a person can change before confirming, in the form the screens use. */
    fields: z.array(json),
    fingerprint: s,
    status: z.enum(ACTION_STATES),
    result: z.object({ text: s, href: s.optional(), label: s.optional() }).nullable(),
    form: s.optional(),
  }),
  z.object({
    kind: z.literal("notice"),
    tone: z.enum(["info", "error"]),
    text: s,
    href: s.optional(),
    label: s.optional(),
  }),
]);
export type Part = z.output<typeof part>;
export type ConfirmCard = Extract<Part, { kind: "confirm" }>;
export const conversation = z.object({ id: s, title: s, created_at: stamp, updated_at: stamp });
export const assistantAnswers = {
  "/assistant": z.object({
    ready: b,
    enabled: b,
    has_key: b,
    provider: s,
    model: s,
    capabilities: z.array(z.object({ module: s, actions: z.array(z.object({ title: s, level: z.enum(LEVELS) })) })),
    keep_days: n,
    monthly_tokens: n.nullable(),
    usage: z.object({ tokens: n, requests: n, failed: n, actions: n }),
    /** Without a word of what was said. */
    recent: z.array(
      z.object({
        id: n,
        at: stamp,
        place: s,
        outcome: s,
        error_category: s,
        actions: n,
        input_tokens: n,
        output_tokens: n,
        ms: n,
      }),
    ),
    done: z.array(
      z.object({
        id: s,
        action: s,
        level: s,
        status: s,
        entity_type: s,
        entity_id: s,
        error_category: s,
        created_at: stamp,
      }),
    ),
  }),
  "/assistant/conversations": z.array(conversation),
  "/assistant/conversations/:id": conversation.extend({
    messages: z.array(
      z.object({ id: s, role: z.enum(["user", "assistant"]), parts: z.array(part), created_at: stamp }),
    ),
  }),
};
/** One line of the answer while it is being written. */
export type AssistantEvent =
  | { type: "conversation"; id: string; title: string }
  | { type: "doing"; text: string }
  | { type: "text"; text: string }
  | { type: "part"; part: Part }
  | { type: "end" };
/** What the customer's helper on the website answers with. */
export const helperAnswer = z.object({
  text: s,
  products: z.array(siteCard),
  add: z.array(z.object({ variant_id: s, name: s, quantity: n, most: n })),
  links: z.array(z.object({ label: s, href: s })),
});
export type HelperAnswer = z.output<typeof helperAnswer>;
