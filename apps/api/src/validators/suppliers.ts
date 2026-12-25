import { z } from "zod";
import {
  address,
  count,
  country,
  currency,
  day,
  email,
  minor,
  nullable,
  quantity,
  required,
  text,
  uuid,
} from "./fields";
export const inviteSupplier = z.object({ name: required("the business name"), email, contact_name: text() });
export const supplierProfile = z.object({
  name: required("your business name"),
  legal_name: text(),
  contact_name: required("a contact name"),
  phone: required("a phone number", 40),
  address,
  country: country.default("IN"),
  tax_registration: text(60),
  payment_terms: text(500),
  default_currency: currency.default("INR"),
});
/** A supplier as you write it down yourself. Only the name is needed. */
export const supplier = z.object({
  draft_id: uuid.nullish(),
  name: required("the business name"),
  legal_name: text(),
  contact_name: text(),
  email: z.union([z.literal(""), email]).default(""),
  phone: text(40),
  address,
  country: country.default("IN"),
  tax_registration: text(60),
  payment_terms: text(500),
  payment_terms_days: z.number().int().min(0).max(365).default(30),
  default_currency: currency.default("INR"),
  details: z.record(z.string().max(60), z.unknown()).optional(),
});
export type SupplierInput = z.output<typeof supplier>;
export type SupplierProfile = z.output<typeof supplierProfile>;
export const registerSupplier = supplierProfile.extend({
  token: z.string().min(20).max(200),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
});
export const supplierDecision = z.object({ status: z.enum(["approved", "active", "suspended"]), note: text(1000) });
export const proposal = z.object({
  name: required("the product name"),
  description: text(5000),
  category: text(100),
  manufacturer: text(),
  source_location: text(),
  origin_country: country.default("IN"),
  hs_code: text(20),
  currency: currency.default("INR"),
  unit_cost_minor: minor,
  moq: quantity.default(1),
  available_quantity: count.default(0),
  lead_time_days: count.default(0),
  weight_g: count.default(0),
  length_mm: count.default(0),
  width_mm: count.default(0),
  height_mm: count.default(0),
  packaging: text(500),
  payment_terms: text(500),
  supplier_sku: text(60),
  variants: z
    .array(
      z.object({
        title: required("the variant name", 100),
        attributes: z.record(z.string().max(40), z.string().max(80)).default({}),
        unit_cost_minor: minor.optional(),
        supplier_sku: text(60),
      }),
    )
    .max(50)
    .default([]),
});
export type ProposalInput = z.output<typeof proposal>;
export const proposalMove = z.object({ status: z.enum(["submitted", "withdrawn", "draft"]) });
export const negotiation = z.object({
  body: required("a message", 4000),
  offered_unit_cost_minor: nullable(minor),
  offered_moq: nullable(quantity),
});
export const proposalDecision = z.object({
  approve: z.boolean(),
  note: text(1000),
  sku: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{2,50}$/, "Use letters, numbers, dots or dashes for the SKU.")
    .or(z.literal(""))
    .default(""),
});
export const sourcingRequest = z.object({
  title: required("a title"),
  description: text(4000),
  variant_id: nullable(uuid),
  quantity,
  needed_by: nullable(day),
  supplier_ids: z.array(uuid).min(1, "Choose at least one supplier.").max(50),
});
export const quotation = z.object({
  currency: currency.default("INR"),
  unit_cost_minor: minor,
  moq: quantity.default(1),
  lead_time_days: count,
  valid_until: nullable(day),
  notes: text(2000),
});
export const requisition = z.object({ variant_id: uuid, quantity, reason: text(1000) });
