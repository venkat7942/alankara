import { z } from "zod";
import { minor, required, text, uuid } from "./fields";
const line = z.object({
  variant_id: uuid,
  quantity: z.number().int().min(1).max(20, "One order can have 20 of a product."),
});
const distinct = (v: { variant_id: string }[]) => new Set(v.map((l) => l.variant_id)).size === v.length;
export const cart = z.object({ lines: z.array(line).max(50).refine(distinct, "A product is in the cart twice.") });
export const checkout = z.object({
  key: z.uuid(),
  lines: z
    .array(line.extend({ price_minor: minor }))
    .min(1, "Your cart is empty.")
    .max(50)
    .refine(distinct, "A product is in the cart twice."),
});
export type CheckoutInput = z.output<typeof checkout>;
export const practicePayment = z.object({
  email: z.email("Enter an email address like name@example.com."),
  address: z.object({
    name: required("the name", 100),
    phone: text(30),
    line1: required("the street and number", 200),
    line2: text(200),
    city: required("the city", 100),
    state: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "Choose the state."),
    postal_code: z
      .string()
      .trim()
      .regex(/^\d{5}(-\d{4})?$/, "Enter a ZIP code like 85001."),
    country: z.literal("US").default("US"),
  }),
  result: z.enum(["paid", "declined"]).default("paid"),
});
export type PracticePayment = z.output<typeof practicePayment>;
export const findOrder = z.object({
  number: required("the order number", 40),
  email: z.email("Enter the email address you used for the order."),
});
export const askCancel = z.object({ reason: text(500) });
export const askReturn = z.object({
  reason: required("the reason", 500),
  lines: z
    .array(z.object({ order_line_id: uuid, quantity: z.number().int().min(0).max(1000) }))
    .min(1)
    .max(100),
});
