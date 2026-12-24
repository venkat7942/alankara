import { z } from "zod";
import {
  count,
  country,
  currency,
  day,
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
export const purchaseOrder = z.object({
  supplier_id: uuid,
  warehouse_id: uuid,
  currency: currency.default("INR"),
  advance_bp: z.number().int().min(0).max(10000).default(0),
  expected_ship_date: nullable(day),
  payment_terms: text(500),
  notes: text(4000),
  requisition_ids: z.array(uuid).default([]),
  lines: z
    .array(z.object({ variant_id: uuid, quantity, unit_cost_minor: minor }))
    .min(1, "Add at least one product.")
    .max(200),
});
export type PurchaseOrderInput = z.output<typeof purchaseOrder>;
export const poMove = z.object({
  status: z.enum(["approved", "sent", "draft", "cancelled", "closed"]),
  note: text(1000),
});
export const poSupplierMove = z.object({
  status: z.enum(["accepted", "rejected", "in_procurement", "ready_to_ship"]),
  note: text(1000),
});
export const milestone = z.object({
  title: required("what was done"),
  percent: z.number().int().min(0).max(100),
  note: text(1000),
});
const shipmentHeader = z.object({
  origin: text(),
  origin_country: country.default("IN"),
  carrier: text(100),
  tracking_number: text(100),
  airway_bill: text(100),
  cartons: count.default(0),
  weight_g: count.default(0),
  customs_classification: text(100),
  expected_at: nullable(day),
});
export const shipment = shipmentHeader.extend({
  lines: z
    .array(z.object({ po_line_id: uuid, quantity: count }))
    .max(200)
    .transform((l) => l.filter((x) => x.quantity > 0))
    .refine((l) => l.length > 0, "Choose what is in this shipment."),
});
export type ShipmentInput = z.output<typeof shipment>;
export const shipmentEdit = shipmentHeader.extend({ exception_note: z.string().trim().max(1000).optional() });
export const shipmentMove = z.object({
  status: z.enum(["dispatched", "in_transit", "customs_clearance", "released", "delivered", "cancelled"]),
  note: text(1000),
});
export const compliance = z.object({ status: z.enum(["cleared", "blocked"]), notes: text(2000) });
export const cost = z
  .object({
    type: z.enum(["freight", "insurance", "customs", "brokerage", "packaging", "other"]),
    description: text(500),
    currency: currency.default("USD"),
    amount_minor: minor,
    allocation: z.enum(["quantity", "weight", "value", "manual"]).default("quantity"),
    manual_shares: nullable(z.record(uuid, nullable(minorOrZero))),
    cost_date: day,
  })
  .transform((c) => ({
    ...c,
    manual_shares:
      c.allocation === "manual"
        ? Object.fromEntries(Object.entries(c.manual_shares ?? {}).map(([k, v]) => [k, v ?? 0]))
        : null,
  }));
export const receipt = z.object({
  idempotency_key: key,
  note: text(1000),
  lines: z
    .array(
      z.object({
        shipment_line_id: uuid,
        bin_id: uuid,
        batch_number: text(60),
        accepted: count,
        damaged: count.default(0),
        rejected: count.default(0),
        missing: count.default(0),
        note: text(500),
      }),
    )
    .min(1),
});
export const bill = z.object({
  purchase_order_id: uuid,
  supplier_invoice_number: required("the invoice number", 60),
  invoice_date: day,
  due_date: nullable(day),
  other_charges_minor: minorOrZero.default(0),
  note: text(1000),
  lines: z
    .array(z.object({ po_line_id: uuid, quantity: count, unit_cost_minor: minor }))
    .transform((l) => l.filter((x) => x.quantity > 0))
    .refine((l) => l.length > 0, "Add at least one line."),
});
export type BillInput = z.output<typeof bill>;
export const resolution = z.object({ resolution: z.enum(["credit", "accepted"]), note: required("the reason", 1000) });
export const credit = z.object({
  amount_minor: minor,
  reason: required("the reason", 1000),
  return_id: nullable(uuid),
});
export const payment = z.object({
  idempotency_key: key,
  purchase_order_id: nullable(uuid),
  bill_id: nullable(uuid),
  amount_minor: minor,
  method: required("how it was paid", 100),
  reference: required("the bank reference", 200),
  paid_on: day,
  fx_rate: z
    .union([z.literal("").transform(() => null), rate])
    .nullish()
    .transform((v) => v ?? null),
});
export const supplierReturn = z.object({
  purchase_order_id: uuid,
  reason: required("the reason", 1000),
  lines: z
    .array(z.object({ po_line_id: uuid, quantity: count }))
    .transform((l) => l.filter((x) => x.quantity > 0))
    .refine((l) => l.length > 0, "Choose what goes back."),
});
export const supplierReturnMove = z.object({
  status: z.enum(["approved", "cancelled", "sent_back", "disposed", "closed"]),
  tracking_number: text(100),
});
export const landed = z.object({ finalize: z.boolean(), absorb_losses: z.boolean().default(false) });
