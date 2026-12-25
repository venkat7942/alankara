import { env } from "@/config/env";
import type { PurchaseOrderInput } from "@/validators/purchasing";
import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import { write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, forbidden, invalid } from "@/utilities/errors";
import type { Term } from "@alankara/shared/utilities/buying";
import type { Values } from "@alankara/shared/utilities/fields";
import { formatMoney } from "@alankara/shared/utilities/money";
import { audit, business, email, rateFor, requireOwnerOr, requireRole, today } from "./common";
import { details } from "./config";
import { finish, madeFrom } from "./drafts";
import { putTerms } from "./payment-schedule";
import { usable } from "./suppliers";

/** Writes the lines and works out the total: goods and tax. */
export async function putLines(tx: Tx, po: base.Row<"purchase_orders">, lines: PurchaseOrderInput["lines"]) {
  let total = 0;
  for (const line of lines) {
    const variant = await purchasing.variantWithProduct(tx, line.variant_id, po.supplier_id);
    if (!variant) throw invalid("One of the products no longer exists.");
    await base.insert(tx, "po_lines", {
      purchase_order_id: po.id,
      variant_id: line.variant_id,
      description: variant.title === "Default" ? variant.name : `${variant.name}, ${variant.title}`,
      supplier_sku: variant.supplier_sku ?? "",
      quantity: line.quantity,
      unit_cost_minor: line.unit_cost_minor,
    });
    total += line.quantity * line.unit_cost_minor;
  }
  return base.update(tx, "purchase_orders", po.id, {
    total_minor: total + po.tax_cost_minor + po.tax_recoverable_minor,
  });
}
export function create(actor: Actor, input: PurchaseOrderInput) {
  requireRole(actor, "procurement");
  const { lines, requisition_ids, terms, draft_id, details: given, ...header } = input;
  return write(actor, async (tx) => {
    const before = await madeFrom(tx, actor, draft_id);
    if (before) return (await base.find(tx, "purchase_orders", { id: before }))!;
    await usable(tx, input.supplier_id);
    const fx = await rateFor(tx, input.currency, today());
    const po = await base.insert(tx, "purchase_orders", {
      ...header,
      details: await details(tx, "purchase_order", given ?? {}, {}, given !== undefined),
      number: await base.nextNumber(tx, "PO"),
      fx_rate: fx.rate,
      fx_date: fx.date,
      created_by: actor.userId,
    });
    for (const id of requisition_ids) {
      await base.lock(tx, "requisitions", id);
      await base.setStatus(tx, "requisitions", id, "converted", po.number, { purchase_order_id: po.id });
    }
    await audit(tx, actor, "purchase_order.created", "purchase_order", po.id, { number: po.number });
    await finish(tx, draft_id, po.id);
    const saved = await putLines(tx, po, lines);
    return terms ? putTerms(tx, po.id, terms) : saved;
  });
}
export function edit(actor: Actor, id: string, input: PurchaseOrderInput) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", id);
    if (po.status !== "draft") throw conflict("Only draft purchase orders can be edited.");
    await purchasing.deleteDraftLines(tx, id);
    const { lines, terms, details: given, requisition_ids, draft_id, ...typed } = input,
      header: Partial<typeof typed> = typed;
    void [requisition_ids, draft_id];
    // The schedule writes these two, so an edit without a schedule leaves them alone.
    if (!terms && (await base.find(tx, "payment_terms", { purchase_order_id: id }))) {
      delete header.payment_terms;
      delete header.advance_bp;
    }
    const fx = await rateFor(tx, input.currency, today());
    const saved = await putLines(
      tx,
      await base.update(tx, "purchase_orders", id, {
        ...header,
        ...(given && { details: await details(tx, "purchase_order", given, po.details as Values) }),
        fx_rate: fx.rate,
        fx_date: fx.date,
      }),
      lines,
    );
    if (terms) await putTerms(tx, id, terms);
    await audit(tx, actor, "purchase_order.edited", "purchase_order", id, {
      before_minor: po.total_minor,
      after_minor: saved.total_minor,
    });
    return (await base.find(tx, "purchase_orders", { id }))!;
  });
}
export function staffMove(
  actor: Actor,
  id: string,
  status: "approved" | "sent" | "draft" | "cancelled" | "closed",
  note: string,
) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", id);
    if (status === "approved" && po.created_by === actor.userId && (await business(tx)).settings.separateApprover)
      throw forbidden();
    if (status === "cancelled" && (await base.find(tx, "supplier_payments", { purchase_order_id: id })))
      throw conflict("An advance was recorded for this order. Settle it with the supplier before cancelling.");
    if (status === "closed" && (await purchasing.unbilledOrOpen(tx, id)))
      throw conflict("Close it after every accepted unit is billed and every bill is paid.");
    const row = await base.setStatus(
      tx,
      "purchase_orders",
      id,
      status,
      note,
      status === "approved" ? { approved_by: actor.userId, approved_at: new Date() } : {},
    );
    // A supplier without a login gets the PDF from you, not an email that leads to a sign-in page.
    const s = await base.find(tx, "suppliers", { id: po.supplier_id });
    if (status === "sent" && s?.email && (await base.find(tx, "supplier_users", { supplier_id: s.id }))) {
      await email(
        tx,
        `po-sent:${id}:${Date.now()}`,
        s.email,
        `Purchase order ${po.number}`,
        [
          `We have sent you purchase order ${po.number} for ${formatMoney(po.total_minor, po.currency)}.`,
          "Please accept or reject it in the supplier portal.",
        ],
        { label: "Open the purchase order", url: `${env().APP_URL}/supplier/purchase-orders/${id}` },
      );
    }
    if (status === "cancelled" && po.kind === "replacement") {
      const d = await base.find(tx, "supplier_disputes", { replacement_order_id: id });
      if (d?.status === "agreed")
        await base.setStatus(tx, "supplier_disputes", d.id, "open", `${po.number} was cancelled`, {
          outcome: "",
          replacement_order_id: null,
        });
    }
    await audit(tx, actor, `purchase_order.${status}`, "purchase_order", id, { note });
    return row;
  });
}
/** The payment schedule can still change after the order is sent. What was paid stays paid. */
export function setTerms(actor: Actor, id: string, terms: Term[]) {
  requireRole(actor, "procurement", "finance");
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", id);
    if (["closed", "cancelled"].includes(po.status)) throw conflict("This order is finished.");
    await audit(tx, actor, "purchase_order.payment_schedule", "purchase_order", id, { terms });
    return putTerms(tx, id, terms);
  });
}
export function supplierMove(
  actor: Actor,
  id: string,
  status: "accepted" | "rejected" | "in_procurement" | "ready_to_ship",
  note: string,
) {
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", id);
    requireOwnerOr(actor, po.supplier_id, "procurement");
    if (status === "rejected" && !note) throw invalid("Say why you are rejecting this order.");
    const row = await base.setStatus(
      tx,
      "purchase_orders",
      id,
      status,
      note,
      status === "accepted" || status === "rejected" ? { response_note: note } : {},
    );
    if (status === "accepted") {
      const s = await base.lock(tx, "suppliers", po.supplier_id);
      if (s.status === "approved") await base.setStatus(tx, "suppliers", s.id, "active", `Accepted ${po.number}`);
    }
    await audit(tx, actor, `purchase_order.${status}`, "purchase_order", id, { note });
    return row;
  });
}
export function milestone(actor: Actor, id: string, input: { title: string; percent: number; note: string }) {
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", id);
    requireOwnerOr(actor, po.supplier_id, "procurement");
    if (po.status === "accepted") await base.setStatus(tx, "purchase_orders", id, "in_procurement", input.title);
    else if (po.status !== "in_procurement")
      throw conflict("Progress can be added after the order is accepted and before it ships.");
    await audit(tx, actor, "purchase_order.progress", "purchase_order", id, input);
    return base.insert(tx, "po_milestones", { ...input, purchase_order_id: id, created_by: actor.userId });
  });
}
/** Accepts that the rest will never ship: the order shrinks to what did. */
export function cancelRemaining(actor: Actor, id: string, note: string) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", id);
    if (!["shipped", "partially_received"].includes(po.status))
      throw conflict("This works after part of the order has shipped.");
    const before = await base.lockAll(tx, "po_lines", { purchase_order_id: id });
    await purchasing.shrinkToShipped(tx, id);
    await audit(tx, actor, "purchase_order.remaining_cancelled", "purchase_order", id, {
      note,
      lines: before.map((l) => ({ id: l.id, from: l.quantity, to: l.shipped })),
    });
    await settleReceived(tx, id);
    return { id };
  });
}
/** Moves the order to partially received or received, from what has been counted in. */
export async function settleReceived(tx: Tx, id: string) {
  const po = await base.lock(tx, "purchase_orders", id);
  const lines = await base.list(tx, "po_lines", { purchase_order_id: id });
  const counted = lines.some((l) => l.received + l.missing > 0);
  const next = lines.every((l) => l.received + l.missing === l.quantity)
    ? "received"
    : counted
      ? "partially_received"
      : po.status;
  if (next === po.status) return;
  await base.setStatus(tx, "purchase_orders", id, next);
  const d = next === "received" && (await base.find(tx, "supplier_disputes", { replacement_order_id: id }));
  if (d && d.status === "agreed")
    await base.setStatus(tx, "supplier_disputes", d.id, "closed", `${po.number} arrived`, { closed_at: new Date() });
}
