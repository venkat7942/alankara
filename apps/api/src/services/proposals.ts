import type { ProposalInput } from "@/validators/suppliers";
import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import { write } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { audit, email, requireOwnerOr, requireRole, requireSupplier } from "./common";

export function save(actor: Actor, id: string | null, input: ProposalInput) {
  const supplierId = requireSupplier(actor);
  return write(actor, async (tx) => {
    const supplier = await base.lock(tx, "suppliers", supplierId);
    if (supplier.status === "suspended")
      throw conflict("Your account is suspended. Contact us before sending products.");
    if (!id) return base.insert(tx, "proposals", { ...input, supplier_id: supplierId });
    const row = await base.lock(tx, "proposals", id);
    requireOwnerOr(actor, row.supplier_id);
    if (row.status !== "draft")
      throw conflict("Only drafts can be edited. Withdraw it first, or reply in the negotiation.");
    return base.update(tx, "proposals", id, { ...input, updated_at: new Date() });
  });
}
export function move(actor: Actor, id: string, status: "submitted" | "withdrawn" | "draft") {
  const supplierId = requireSupplier(actor);
  return write(actor, async (tx) => {
    const row = await base.lock(tx, "proposals", id);
    requireOwnerOr(actor, row.supplier_id);
    await base.setStatus(tx, "proposals", id, status);
    await audit(tx, actor, `proposal.${status}`, "proposal", id, { supplier_id: supplierId });
    return { id, status };
  });
}
/** Either side can write. A counter-offer from the supplier updates the price on the proposal; ours is only an offer until they agree. */
export function negotiate(
  actor: Actor,
  id: string,
  input: { body: string; offered_unit_cost_minor: number | null; offered_moq: number | null },
) {
  return write(actor, async (tx) => {
    const row = await base.lock(tx, "proposals", id);
    requireOwnerOr(actor, row.supplier_id, "procurement");
    if (row.status === "submitted") await base.setStatus(tx, "proposals", id, "negotiating");
    else if (row.status !== "negotiating") throw conflict("This proposal is not open for negotiation.");
    await base.insert(tx, "proposal_messages", {
      proposal_id: id,
      side: actor.supplierId ? "supplier" : "business",
      ...input,
      created_by: actor.userId,
    });
    if (actor.supplierId)
      await base.update(tx, "proposals", id, {
        unit_cost_minor: input.offered_unit_cost_minor ?? undefined,
        moq: input.offered_moq ?? undefined,
        updated_at: new Date(),
      });
    else {
      const s = await base.find(tx, "suppliers", { id: row.supplier_id });
      await email(tx, `proposal-reply:${id}:${Date.now()}`, s!.email, `A reply about ${row.name}`, [input.body]);
    }
    await audit(tx, actor, "proposal.message", "proposal", id, {
      offered_unit_cost_minor: input.offered_unit_cost_minor,
    });
    return { id };
  });
}
/** Approving copies the proposal into the product master and remembers this supplier's cost for every variant. */
export function decide(actor: Actor, id: string, input: { approve: boolean; note: string; sku: string }) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const p = await base.lock(tx, "proposals", id);
    if (!input.approve) {
      await base.setStatus(tx, "proposals", id, "rejected", input.note, { decision_note: input.note });
      await audit(tx, actor, "proposal.rejected", "proposal", id, { note: input.note });
      return { id, status: "rejected" };
    }
    if (!input.sku) throw invalid("Enter a SKU for the product.");
    const product = await base.insert(tx, "products", {
      name: p.name,
      description: p.description,
      category: p.category,
      origin_country: p.origin_country,
      hs_code: p.hs_code,
    });
    const variants: { title: string; attributes: object; unit_cost_minor?: number; supplier_sku?: string }[] = p
      .variants.length
      ? p.variants
      : [{ title: "Default", attributes: {} }];
    for (const [i, v] of variants.entries()) {
      const variant = await base.insert(tx, "variants", {
        product_id: product.id,
        sku: variants.length > 1 ? `${input.sku}-${i + 1}` : input.sku,
        title: v.title,
        attributes: v.attributes,
        weight_g: p.weight_g,
      });
      await purchasing.upsertSupplierProduct(tx, {
        supplier_id: p.supplier_id,
        variant_id: variant.id,
        supplier_sku: v.supplier_sku || p.supplier_sku,
        currency: p.currency,
        unit_cost_minor: v.unit_cost_minor ?? p.unit_cost_minor,
        moq: p.moq,
        lead_time_days: p.lead_time_days,
      });
    }
    await purchasing.copyProposalImages(tx, id, product.id);
    await base.setStatus(tx, "proposals", id, "approved", input.note, {
      decision_note: input.note,
      product_id: product.id,
    });
    await audit(tx, actor, "proposal.approved", "proposal", id, { product_id: product.id });
    return { id, status: "approved", product_id: product.id };
  });
}
