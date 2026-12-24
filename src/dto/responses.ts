import { z } from "zod";

/** The value as plain JSON, holding only the fields its shape lists. Everything else stays on the server. */
export const shapeAnswer = (shape: z.ZodType, value: unknown): unknown =>
  shape.parse(JSON.parse(JSON.stringify(value ?? null)));
export const list = <T extends z.ZodType>(row: T) => z.object({ rows: z.array(row), more: z.boolean() });
const text = z.string().nullish();
/** What a change answers unless its route says otherwise: enough to find the record, and no more. */
export const written = z
  .object({
    id: z.union([z.string(), z.number()]).nullish(),
    number: text,
    status: text,
    ok: z.boolean().nullish(),
    supplier_id: text,
    product_id: text,
    variant_id: text,
    bill_id: text,
    credit_id: text,
    user_id: text,
    price_minor: z.number().nullish(),
    repeated: z.boolean().nullish(),
    queued: z.union([z.boolean(), z.number()]).nullish(),
  })
  .nullable();
export const rate = z.object({
  id: z.string(),
  provider: z.string(),
  service: z.string(),
  amountMinor: z.number(),
  currency: z.string(),
  days: z.number().nullable(),
});
export const upload = z.object({
  document_id: z.string(),
  upload: z.object({ path: z.string(), token: z.string(), url: z.string() }),
});
export const quote = z
  .object({
    landed_cost_minor: z.string(),
    cost_status: z.string(),
    target_margin_bp: z.number(),
    suggested_price_minor: z.number(),
    result: z.object({
      netPriceMinor: z.number(),
      feesMinor: z.number(),
      grossProfitMinor: z.number(),
      grossMarginBp: z.number(),
      contributionMinor: z.number(),
      contributionMarginBp: z.number(),
      breakEvenMinor: z.number(),
      discountImpactMinor: z.number(),
    }),
  })
  .nullable();
export const shop = z.object({
  name: z.string(),
  locations: z.array(z.object({ id: z.string(), name: z.string() })),
});
