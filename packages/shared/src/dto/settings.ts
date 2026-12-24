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
});
export type Settings = z.infer<typeof settingsSchema>;
