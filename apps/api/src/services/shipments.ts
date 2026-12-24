import type { ShipmentInput } from "@/validators/purchasing";
import * as base from "@/repositories/base";
import { write } from "@/repositories/db";
import { setCompliance } from "@/repositories/purchasing";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { toUsdMinor } from "@/utilities/money";
import { audit, rateFor, recordFinancial, requireOwnerOr, requireRole, today } from "./common";

export function create(actor: Actor, input: ShipmentInput) {
  const { lines, ...header } = input;
  return write(actor, async (tx) => {
    const rows = await base.lockAll(tx, "po_lines", { id: lines.map((l) => l.po_line_id) });
    if (rows.length !== lines.length) throw invalid("Pick each purchase order line once.");
    const orders = await base.lockAll(tx, "purchase_orders", {
      id: [...new Set(rows.map((r) => r.purchase_order_id))],
    });
    const first = orders[0]!;
    requireOwnerOr(actor, first.supplier_id, "procurement", "warehouse");
    if (orders.some((o) => o.supplier_id !== first.supplier_id || o.warehouse_id !== first.warehouse_id))
      throw invalid("One shipment can join orders from one supplier going to one warehouse.");
    if (orders.some((o) => !["ready_to_ship", "shipped", "partially_received"].includes(o.status)))
      throw conflict("Mark every order in this shipment as ready to ship first.");
    const shipment = await base.insert(tx, "shipments", {
      ...header,
      supplier_id: first.supplier_id,
      warehouse_id: first.warehouse_id,
      number: await base.nextNumber(tx, "SHP"),
      created_by: actor.userId,
    });
    await base.insert(tx, "shipment_compliance", { shipment_id: shipment.id });
    for (const line of lines) {
      const row = rows.find((r) => r.id === line.po_line_id)!;
      if (row.shipped + line.quantity > row.quantity)
        throw conflict(`Only ${row.quantity - row.shipped} of ${row.description} are left to ship.`);
      await base.increment(tx, "po_lines", row.id, { shipped: line.quantity });
      await base.insert(tx, "shipment_lines", {
        shipment_id: shipment.id,
        po_line_id: row.id,
        quantity: line.quantity,
      });
    }
    await audit(tx, actor, "shipment.created", "shipment", shipment.id, {
      number: shipment.number,
      units: lines.reduce((n, l) => n + l.quantity, 0),
    });
    return shipment;
  });
}
export function edit(
  actor: Actor,
  id: string,
  input: Partial<Omit<ShipmentInput, "lines">> & { exception_note?: string },
) {
  return write(actor, async (tx) => {
    const row = await base.lock(tx, "shipments", id);
    requireOwnerOr(actor, row.supplier_id, "procurement", "warehouse");
    if (["inspected", "cancelled"].includes(row.status)) throw conflict("This shipment is finished.");
    await audit(tx, actor, input.exception_note ? "shipment.exception" : "shipment.updated", "shipment", id, input);
    return base.update(tx, "shipments", id, input);
  });
}
const BY_SUPPLIER = ["dispatched", "in_transit", "cancelled"];
export function move(actor: Actor, id: string, status: string, note: string) {
  return write(actor, async (tx) => {
    const s = await base.lock(tx, "shipments", id);
    requireOwnerOr(actor, s.supplier_id, "procurement", "warehouse");
    if (actor.supplierId && !BY_SUPPLIER.includes(status)) throw conflict("The warehouse team records this step.");
    if (status === "inspected") throw conflict("A shipment becomes inspected when all of its goods are received.");
    if (status === "dispatched") {
      if (!s.carrier || !(s.tracking_number || s.airway_bill))
        throw invalid("Enter the carrier and a tracking number or airway bill first.");
      const docs = await base.list(tx, "documents", { owner_type: "shipment", owner_id: id, uploaded: true });
      const missing = ["commercial_invoice", "packing_list"].filter((k) => !docs.some((d) => d.kind === k));
      if (missing.length)
        throw invalid(`Upload the ${missing.map((m) => m.replace("_", " ")).join(" and the ")} first.`);
    }
    if (status === "released" || status === "delivered") {
      const c = await base.find(tx, "shipment_compliance", { shipment_id: id });
      if (c?.status !== "cleared") throw conflict("Finish the import compliance review first.");
    }
    const lines = await base.list(tx, "shipment_lines", { shipment_id: id });
    if (status === "cancelled")
      for (const l of lines) await base.increment(tx, "po_lines", l.po_line_id, { shipped: -l.quantity });
    const row = await base.setStatus(
      tx,
      "shipments",
      id,
      status,
      note,
      status === "dispatched"
        ? { dispatched_at: new Date() }
        : status === "delivered"
          ? { delivered_at: new Date() }
          : {},
    );
    if (status === "dispatched") {
      const poLines = await base.list(tx, "po_lines", { id: lines.map((l) => l.po_line_id) });
      for (const poId of new Set(poLines.map((l) => l.purchase_order_id))) {
        const po = await base.lock(tx, "purchase_orders", poId);
        if (po.status === "ready_to_ship") await base.setStatus(tx, "purchase_orders", poId, "shipped", s.number);
      }
    }
    await audit(tx, actor, `shipment.${status}`, "shipment", id, { note });
    return row;
  });
}
export function reviewCompliance(actor: Actor, id: string, input: { status: "cleared" | "blocked"; notes: string }) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    await base.lock(tx, "shipments", id);
    await setCompliance(tx, id, input.status, input.notes, actor.userId);
    await audit(tx, actor, `shipment.compliance_${input.status}`, "shipment", id, { notes: input.notes });
    return { id, ...input };
  });
}
export type CostInput = {
  type: "freight" | "insurance" | "customs" | "brokerage" | "packaging" | "other";
  description: string;
  currency: string;
  amount_minor: number;
  allocation: "quantity" | "weight" | "value" | "manual";
  manual_shares: Record<string, number> | null;
  cost_date: string;
};
export function addCost(actor: Actor, id: string, input: CostInput) {
  return write(actor, async (tx) => {
    const s = await base.lock(tx, "shipments", id);
    requireOwnerOr(actor, s.supplier_id, "procurement", "finance");
    if (await base.find(tx, "landed_cost_runs", { shipment_id: id, status: "final" }))
      throw conflict("Landed cost is final for this shipment.");
    const { cost_date, ...values } = input;
    const fx = await rateFor(tx, input.currency, cost_date);
    const usd = toUsdMinor(input.amount_minor, fx.rate);
    if (input.allocation === "manual" && Object.values(input.manual_shares ?? {}).reduce((a, b) => a + b, 0) !== usd)
      throw invalid(`Manual shares must add up to ${usd / 100} USD.`);
    const row = await base.insert(tx, "shipment_costs", {
      ...values,
      shipment_id: id,
      fx_rate: fx.rate,
      fx_date: fx.date,
      base_minor: usd,
      from_supplier: Boolean(actor.supplierId),
      created_by: actor.userId,
    });
    await recordFinancial(tx, {
      type: input.type === "customs" ? "customs.recorded" : "freight.recorded",
      sourceType: "shipment_cost",
      sourceId: row.id,
      key: row.id,
      date: cost_date,
      currency: input.currency,
      amount: input.amount_minor,
      rate: fx.rate,
      usd,
      lines: [{ type: input.type, description: input.description, amount_minor: input.amount_minor }],
      refs: { shipment: s.number },
    });
    await audit(tx, actor, "shipment.cost_added", "shipment", id, {
      type: input.type,
      amount_minor: input.amount_minor,
      currency: input.currency,
    });
    return row;
  });
}
export function voidCost(actor: Actor, costId: string) {
  requireRole(actor, "procurement", "finance");
  return write(actor, async (tx) => {
    const c = await base.lock(tx, "shipment_costs", costId, "Cost");
    if (c.voided) throw conflict("This cost was already removed.");
    if (await base.find(tx, "landed_cost_runs", { shipment_id: c.shipment_id, status: "final" }))
      throw conflict("Landed cost is final for this shipment.");
    await base.update(tx, "shipment_costs", costId, { voided: true });
    await recordFinancial(tx, {
      type: c.type === "customs" ? "customs.recorded" : "freight.recorded",
      sourceType: "shipment_cost",
      sourceId: c.id,
      key: `${c.id}:void`,
      date: today(),
      currency: c.currency,
      amount: -c.amount_minor,
      rate: c.fx_rate,
      usd: -c.base_minor,
      refs: { reverses: c.id },
    });
    await audit(tx, actor, "shipment.cost_removed", "shipment", c.shipment_id, { cost_id: costId });
    return { id: costId };
  });
}
