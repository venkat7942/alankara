import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import { write } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, notFound } from "@/utilities/errors";
import { audit, email, requireRole, requireSupplier } from "./common";
import { usable } from "./suppliers";

export function createRequest(
  actor: Actor,
  input: {
    title: string;
    description: string;
    variant_id: string | null;
    quantity: number;
    needed_by: string | null;
    supplier_ids: string[];
  },
) {
  requireRole(actor, "procurement");
  const { supplier_ids, ...values } = input;
  return write(actor, async (tx) => {
    const request = await base.insert(tx, "sourcing_requests", {
      ...values,
      number: await base.nextNumber(tx, "RFQ"),
      created_by: actor.userId,
    });
    for (const supplierId of new Set(supplier_ids)) {
      const supplier = await usable(tx, supplierId);
      await base.insert(tx, "sourcing_request_suppliers", { request_id: request.id, supplier_id: supplierId });
      await email(tx, `rfq:${request.id}:${supplierId}`, supplier.email, `Please quote: ${input.title}`, [
        `We need ${input.quantity} units. Request ${request.number}.`,
        input.description,
      ]);
    }
    await audit(tx, actor, "sourcing_request.created", "sourcing_request", request.id, {
      suppliers: supplier_ids.length,
    });
    return request;
  });
}
export function quote(
  actor: Actor,
  requestId: string,
  input: {
    currency: string;
    unit_cost_minor: number;
    moq: number;
    lead_time_days: number;
    valid_until: string | null;
    notes: string;
  },
) {
  const supplierId = requireSupplier(actor);
  return write(actor, async (tx) => {
    if (!(await base.find(tx, "sourcing_request_suppliers", { request_id: requestId, supplier_id: supplierId })))
      throw notFound("Request");
    const request = await base.lock(tx, "sourcing_requests", requestId);
    if (request.status !== "open") throw conflict("This request is closed.");
    const old = await base.find(tx, "quotations", { request_id: requestId, supplier_id: supplierId });
    const row = old
      ? await base.update(tx, "quotations", old.id, { ...input, status: "submitted" })
      : await base.insert(tx, "quotations", { ...input, request_id: requestId, supplier_id: supplierId });
    await audit(tx, actor, old ? "quotation.revised" : "quotation.submitted", "quotation", row.id, {
      unit_cost_minor: input.unit_cost_minor,
      currency: input.currency,
      before: old?.unit_cost_minor,
    });
    return row;
  });
}
/** Picks one quote, declines the rest, and stores the agreed cost so it fills in on the purchase order. */
export function selectQuote(actor: Actor, quotationId: string) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const picked = await base.lock(tx, "quotations", quotationId);
    const request = await base.lock(tx, "sourcing_requests", picked.request_id);
    for (const q of await base.lockAll(tx, "quotations", { request_id: request.id, status: "submitted" }))
      await base.setStatus(tx, "quotations", q.id, q.id === quotationId ? "selected" : "declined");
    await base.setStatus(tx, "sourcing_requests", request.id, "awarded");
    if (request.variant_id)
      await purchasing.upsertSupplierProduct(tx, {
        supplier_id: picked.supplier_id,
        variant_id: request.variant_id,
        supplier_sku: "",
        currency: picked.currency,
        unit_cost_minor: picked.unit_cost_minor,
        moq: picked.moq,
        lead_time_days: picked.lead_time_days,
      });
    await audit(tx, actor, "quotation.selected", "sourcing_request", request.id, { quotation_id: quotationId });
    return { id: request.id, status: "awarded" };
  });
}
export function closeRequest(actor: Actor, id: string) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    await base.lock(tx, "sourcing_requests", id);
    await audit(tx, actor, "sourcing_request.closed", "sourcing_request", id);
    return base.setStatus(tx, "sourcing_requests", id, "closed");
  });
}
export function requisition(actor: Actor, input: { variant_id: string; quantity: number; reason: string }) {
  requireRole(actor, "procurement", "warehouse", "sales");
  return write(actor, async (tx) => {
    const row = await base.insert(tx, "requisitions", {
      ...input,
      number: await base.nextNumber(tx, "REQ"),
      requested_by: actor.userId,
    });
    await audit(tx, actor, "requisition.submitted", "requisition", row.id, input);
    return row;
  });
}
export function decideRequisition(actor: Actor, id: string, approve: boolean) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    await base.lock(tx, "requisitions", id);
    const row = await base.setStatus(tx, "requisitions", id, approve ? "approved" : "rejected");
    await audit(tx, actor, `requisition.${row.status}`, "requisition", id);
    return row;
  });
}
