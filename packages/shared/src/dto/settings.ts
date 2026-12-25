import { z } from "zod";
const bp = z.number().int().min(0).max(10000);
const minor = z.number().int().min(0);
export const settingsSchema = z.object({
  matchQuantityToleranceBp: bp.default(0),
  matchPriceToleranceBp: bp.default(0),
  matchAmountToleranceMinor: minor.default(0),
  targetMarginBp: bp.default(4000),
  channelFeeBp: bp.default(290),
  channelFeeFixedMinor: minor.default(30),
  domesticShippingMinor: minor.default(500),
  separateApprover: z.boolean().default(false),
  customerEmails: z.enum(["shopify", "alankara"]).default("shopify"),
  agingDays: z.number().int().min(1).default(90),
  /** The website says "Only n left" from this many free units down. */
  lowStockAt: z.number().int().min(0).max(1000).default(3),
  exactStock: z.boolean().default(false),
  soldOut: z.enum(["show", "hide"]).default("show"),
  /** Days in which a customer may ask for a return. Empty: the website offers no return form. */
  returnDays: z.number().int().min(1).max(365).nullable().default(null),
  assistantDays: z.number().int().min(1).max(3650).default(90),
  assistantMonthlyTokens: z.number().int().min(1000).nullable().default(null),
});
export type Settings = z.infer<typeof settingsSchema>;
/** For changes: only what is sent changes. The defaults above are for reading. */
export const settingsChange = z.object(
  Object.fromEntries(Object.entries(settingsSchema.shape).map(([k, v]) => [k, v.unwrap().optional()])),
) as unknown as z.ZodType<Partial<Settings>>;
