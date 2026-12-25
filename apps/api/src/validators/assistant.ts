import { z } from "zod";
import { uuid } from "./fields";
export const question = z
  .object({
    conversation: uuid.nullish(),
    text: z.string().trim().max(4000, "That is too long. Keep it under 4,000 characters.").default(""),
    files: z.array(uuid).max(10, "Attach up to 10 files at a time.").default([]),
    /** Where the person is, such as /admin/orders. */
    page: z.string().max(300).default(""),
    record: z.object({ type: z.string().regex(/^[a-z_]{1,40}$/), id: uuid }).nullish(),
  })
  .refine((v) => v.text || v.files.length, "Type a question first.");
export const cardValues = z.record(z.string().max(80), z.unknown());
export const confirmCard = z.object({ fingerprint: z.string().max(64), sure: z.boolean().default(false) });
export const helperQuestion = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(1000) }))
    .min(1)
    .max(16)
    .refine((m) => m.at(-1)?.role === "user", "Type a question first."),
});
