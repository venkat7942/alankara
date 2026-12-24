import { z } from "zod";
export const uuid = z.uuid();
export const text = (max = 200) => z.string().trim().max(max).default("");
export const required = (label: string, max = 200) => z.string().trim().min(1, `Enter ${label}.`).max(max);
export const quantity = z.number().int().min(1).max(1_000_000);
export const count = z.number().int().min(0).max(1_000_000);
export const minor = z.number().int().min(1, "Enter an amount above zero.").max(1_000_000_000_000);
export const minorOrZero = z.number().int().min(0).max(1_000_000_000_000);
export const currency = z.string().regex(/^[A-Z]{3}$/);
export const country = z.string().regex(/^[A-Z]{2}$/, "Use a two-letter country code.");
export const day = z.iso.date();
export const rate = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,8})?$/, "Enter a rate like 0.0119.")
  .refine((v) => Number(v) > 0, "The rate must be above zero.");
export const email = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
export const key = z.string().min(8).max(100);
export const nullable = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? null);
export const httpsUrl = z.union([z.literal(""), z.url({ protocol: /^https$/ })]).default("");
export const address = z
  .object({ line1: text(), line2: text(), city: text(100), state: text(100), postal_code: text(20), country: text(2) })
  .partial()
  .default({});
