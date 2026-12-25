import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import * as stock from "@/repositories/stock";
import { write } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { toUsdMinor, unitCost, withTax } from "@/utilities/money";
import { matchBill } from "./bills";
import { audit, recordFinancial, requireRole } from "./common";
import { settleReceived } from "./purchase-orders";
import { announce, fillShortages } from "./stock";

export type ReceiptInput = {
  idempotency_key: string;
  note: string;
  lines: {
    shipment_line_id: string;
    bin_id: string;
    batch_number: string;
    accepted: number;
    damaged: number;
    rejected: number;
    missing: number;
    note: string;
  }[];
};

/** Counts goods in. Only accepted units become stock. Posting the same count twice returns the first receipt. */
export function receive(actor: Actor, shipmentId: string, input: ReceiptInput) {
  requireRole(actor, "warehouse");
  return write(actor, async (tx) => {
    const shipment = await base.lock(tx, "shipments", shipmentId);
    const existing = await base.find(tx, "receipts", { idempotency_key: input.idempotency_key });
    if (existing) return { id: existing.id, number: existing.number, repeated: true };
    if (shipment.status !== "delivered") throw conflict("Mark the shipment as delivered before you receive it.");
    const lines = input.lines.filter((l) => l.accepted + l.damaged + l.rejected + l.missing > 0);
    if (!lines.length) throw invalid("Enter the counted quantities.");
    const receipt = await base.insert(tx, "receipts", {
      number: await base.nextNumber(tx, "GRN"),
      shipment_id: shipmentId,
      warehouse_id: shipment.warehouse_id,
      idempotency_key: input.idempotency_key,
      note: input.note,
      received_by: actor.userId,
    });
    const orders = new Set<string>(),
      variants = new Set<string>(),
      eventLines: object[] = [];
    let value = 0;
    for (const l of lines) {
      const sl = await base.lock(tx, "shipment_lines", l.shipment_line_id);
      const bin = await base.find(tx, "bins", { id: l.bin_id });
      if (sl.shipment_id !== shipmentId || bin?.warehouse_id !== shipment.warehouse_id)
        throw invalid("Pick a line and a bin that belong to this shipment and warehouse.");
      const received = l.accepted + l.damaged + l.rejected;
      if (sl.received + sl.missing + received + l.missing > sl.quantity)
        throw conflict(`Only ${sl.quantity - sl.received - sl.missing} units of this line are still expected.`);
      const pl = await base.lock(tx, "po_lines", sl.po_line_id);
      const po = (await base.find(tx, "purchase_orders", { id: pl.purchase_order_id }))!;
      const row = await base.insert(tx, "receipt_lines", {
        receipt_id: receipt.id,
        shipment_line_id: sl.id,
        po_line_id: pl.id,
        variant_id: pl.variant_id,
        bin_id: l.bin_id,
        batch_number: l.batch_number,
        received,
        accepted: l.accepted,
        damaged: l.damaged,
        rejected: l.rejected,
        missing: l.missing,
        note: l.note,
      });
      await base.increment(tx, "shipment_lines", sl.id, { received, missing: l.missing });
      await base.increment(tx, "po_lines", pl.id, {
        received,
        accepted: l.accepted,
        damaged: l.damaged,
        rejected: l.rejected,
        missing: l.missing,
      });
      orders.add(po.id);
      if (!l.accepted) continue;
      const goods = po.total_minor - po.tax_cost_minor - po.tax_recoverable_minor,
        usd = toUsdMinor(withTax(l.accepted * pl.unit_cost_minor, po.tax_cost_minor, goods), po.fx_rate);
      const cost = unitCost(usd, l.accepted);
      const lot = await base.insert(tx, "lots", {
        variant_id: pl.variant_id,
        receipt_line_id: row.id,
        batch_number: l.batch_number || receipt.number,
        supplier_id: shipment.supplier_id,
        unit_cost_minor: cost,
      });
      await stock.lockStock(tx, pl.variant_id, shipment.warehouse_id);
      await stock.move(tx, {
        idempotency_key: `receipt:${row.id}`,
        variant_id: pl.variant_id,
        warehouse_id: shipment.warehouse_id,
        bin_id: l.bin_id,
        lot_id: lot.id,
        quantity: l.accepted,
        type: "receipt",
        unit_cost_minor: cost,
        reference_type: "receipt",
        reference_id: receipt.id,
        actor_id: actor.userId,
      });
      variants.add(pl.variant_id);
      value += usd;
      eventLines.push({ po_line_id: pl.id, description: pl.description, quantity: l.accepted, amount_minor: usd });
    }
    for (const id of variants) {
      await fillShortages(tx, id, shipment.warehouse_id);
      await announce(tx, id);
    }
    for (const id of [...orders].sort()) await settleReceived(tx, id);
    if (
      (await base.list(tx, "shipment_lines", { shipment_id: shipmentId })).every(
        (l) => l.received + l.missing === l.quantity,
      )
    )
      await base.setStatus(tx, "shipments", shipmentId, "inspected", receipt.number);
    if (value)
      await recordFinancial(tx, {
        type: "inventory.received",
        sourceType: "receipt",
        sourceId: receipt.id,
        key: receipt.id,
        currency: "USD",
        amount: value,
        lines: eventLines,
        refs: { receipt: receipt.number, shipment: shipment.number },
      });
    await audit(tx, actor, "receipt.posted", "shipment", shipmentId, {
      receipt: receipt.number,
      accepted: lines.reduce((n, l) => n + l.accepted, 0),
      damaged: lines.reduce((n, l) => n + l.damaged, 0),
      rejected: lines.reduce((n, l) => n + l.rejected, 0),
      missing: lines.reduce((n, l) => n + l.missing, 0),
    });
    for (const billId of await purchasing.billsWaiting(tx, [...orders])) await matchBill(tx, billId, false);
    return { id: receipt.id, number: receipt.number, repeated: false };
  });
}
