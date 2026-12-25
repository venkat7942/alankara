import { z } from "zod";
import { settingsChange } from "@alankara/shared/dto/settings";
import { ROLES } from "@alankara/shared/types/actor";
import {
  address,
  count,
  country,
  currency,
  day,
  email,
  httpsUrl,
  key,
  minor,
  minorOrZero,
  nullable,
  quantity,
  rate,
  required,
  text,
  uuid,
} from "./fields";
export const business = z.object({
  name: required("the business name"),
  legal_name: text(),
  email: z.union([z.literal(""), email]).default(""),
  phone: text(40),
  tax_id: text(60),
  address,
  settings: settingsChange,
});
/** One area of the settings screen. Only the rules that are sent change. */
export const rules = z.object({ settings: settingsChange });
export type BusinessInput = z.output<typeof business>;
export const exchangeRate = z.object({ currency, rate_date: day, usd_per_unit: rate });
export const newCurrency = z.object({ code: currency, name: required("the currency name", 60) });
export const warehouse = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Z0-9-]{2,12}$/, "Use capital letters, numbers and dashes for the code."),
  name: required("the warehouse name"),
  address,
  is_default: z.boolean().default(false),
});
export const bin = z.object({ warehouse_id: uuid, rack: text(40), code: required("the bin code", 40) });
const roles = z.array(z.enum(ROLES)).max(7);
export const staffInvite = z.object({
  email,
  full_name: required("a name"),
  roles: roles.min(1, "Choose at least one role."),
});
export const staffChange = z.object({ roles, active: z.boolean() });
export const product = z.object({
  name: required("the product name"),
  description: text(5000),
  category: text(100),
  brand: text(100),
  origin_country: country.default("IN"),
  hs_code: text(20),
  status: z.enum(["draft", "active", "archived"]).default("draft"),
  compliance_status: z.enum(["pending", "cleared", "blocked"]).default("pending"),
  compliance_notes: text(2000),
});
export type ProductInput = z.output<typeof product>;
export const variant = z.object({
  sku: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{2,60}$/, "Use letters, numbers, dots or dashes for the SKU."),
  barcode: nullable(
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{4,40}$/)
      .or(z.literal("")),
  ).transform((v) => v || null),
  title: required("the variant name", 100),
  attributes: z.record(z.string().max(40), z.string().max(80)).default({}),
  weight_g: count.default(0),
  reorder_level: count.default(5),
  reorder_quantity: quantity.default(20),
  active: z.boolean().default(true),
});
export type VariantInput = z.output<typeof variant>;
export const price = z.object({ price_minor: minor, reason: text(500) });
export const pricing = z.object({
  price_minor: minor.optional(),
  target_margin_bp: count.max(9999).optional(),
  discount_bp: count.max(9999).optional(),
  fee_bp: count.max(9999).optional(),
  fee_fixed_minor: minorOrZero.optional(),
  shipping_minor: minorOrZero.optional(),
});
export const adjustment = z.object({
  idempotency_key: key,
  variant_id: uuid,
  bin_id: uuid,
  quantity: z
    .number()
    .int()
    .refine((n) => n !== 0, "Enter how many units to add or take away."),
  reason: required("the reason", 500),
  write_off: z.boolean().default(false),
  unit_cost_minor: nullable(minorOrZero),
});
export const transfer = z.object({
  idempotency_key: key,
  variant_id: uuid,
  from_bin_id: uuid,
  to_bin_id: uuid,
  quantity,
});
export const upload = z.object({
  owner_id: uuid,
  kind: z.enum([
    "photo",
    "video",
    "invoice",
    "commercial_invoice",
    "packing_list",
    "airway_bill",
    "customs",
    "certificate",
    "other",
  ]),
  filename: required("a file name", 200),
  mime: z.enum(
    [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
      "video/mp4",
      "video/quicktime",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    { error: "That file type is not allowed." },
  ),
  size_bytes: z.number().int().min(1).max(26_214_400, "Files can be up to 25 MB."),
});
export const orderStep = z.object({
  status: z.enum(["picking", "packing", "ready_to_ship", "payment_confirmed", "closed"]),
  note: text(500),
});
export const parcel = z.object({ lines: z.array(z.object({ order_line_id: uuid, quantity: count })).min(1) });
export const tracking = z.object({
  carrier: required("the carrier", 60),
  tracking_number: required("the tracking number", 100),
  tracking_url: httpsUrl,
});
export const shipping = tracking.extend({ shipping_cost_minor: minorOrZero.default(0) });
export const rates = z.object({
  weight_g: quantity,
  length_cm: z.number().positive().max(300),
  width_cm: z.number().positive().max(300),
  height_cm: z.number().positive().max(300),
});
export const buyLabel = z.object({
  rate_id: required("a rate", 100),
  carrier: required("the carrier", 60),
  amount_minor: minor,
});
export const customerReturn = z.object({ reason: required("the reason", 1000), lines: parcel.shape.lines });
export const returnMove = z.object({ status: z.enum(["approved", "rejected", "received", "cancelled", "closed"]) });
export const inspection = z.object({
  bin_id: uuid,
  lines: z.array(z.object({ line_id: uuid, restocked: count, damaged: count })).min(1),
});
/** The key becomes the refund's own ID, so sending the same request again cannot refund twice. */
export const refund = z.object({
  idempotency_key: uuid,
  amount_minor: minor,
  reason: required("the reason", 500),
  return_id: nullable(uuid),
});
export const note = z.object({ note: text(1000) });
export const location = z.object({
  warehouse_id: uuid,
  location_id: z.string().regex(/^gid:\/\/shopify\/Location\/\d+$/, "Choose a Shopify location."),
});
