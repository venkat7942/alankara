import type { DisputeInput } from "@/validators/purchasing";
import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import { write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { withTax } from "@/utilities/money";
import { matchBill } from "./bills";
import { audit, requireRole } from "./common";
import { putLines } from "./purchase-orders";

const COUNTED = ["damaged", "missing", "wrong_item"];
/** A claim against the supplier about counted units, their quality or their price. */
export function open(actor: Actor, input: DisputeInput) {
  requireRole(actor, "procurement", "warehouse");
  return write(actor, async (tx) => {
    const line = await base.lock(tx, "po_lines", input.po_line_id, "Order line"),
      po = (await base.find(tx, "purchase_orders", { id: line.purchase_order_id }))!;
    let receipt = input.receipt_line_id;
    if (COUNTED.includes(input.reason)) {
      const bad = await purchasing.undisputed(tx, line.id),
        fits = bad.find((r) => (receipt ? r.id === receipt : true) && r.free >= input.quantity);
      if (!fits) {
        const most = Math.max(0, ...bad.filter((r) => !receipt || r.id === receipt).map((r) => r.free));
        throw conflict(
          most
            ? `Only ${most} damaged, rejected or missing units of ${line.description} are not in a dispute yet.`
            : `No damaged, rejected or missing units of ${line.description} are left to dispute.`,
        );
      }
      receipt = fits.id;
    } else if (input.quantity > line.quantity) throw invalid(`The order has only ${line.quantity} of these.`);
    const row = await base.insert(tx, "supplier_disputes", {
      number: await base.nextNumber(tx, "DSP"),
      supplier_id: po.supplier_id,
      purchase_order_id: po.id,
      po_line_id: line.id,
      receipt_line_id: receipt,
      reason: input.reason,
      quantity: input.quantity,
      amount_minor: input.amount_minor ?? input.quantity * line.unit_cost_minor,
      currency: po.currency,
      note: input.note,
      created_by: actor.userId,
    });
    await audit(tx, actor, "dispute.opened", "purchase_order", po.id, { number: row.number, reason: row.reason });
    return row;
  });
}
type Dispute = base.Row<"supplier_disputes">;
export function answer(
  actor: Actor,
  id: string,
  input: {
    outcome: "credit" | "replacement" | "not_billed" | "refused" | "reopened";
    amount_minor: number | null;
    note: string;
  },
) {
  requireRole(actor, "procurement", "finance");
  return write(actor, async (tx) => {
    const d = await base.lock(tx, "supplier_disputes", id, "Dispute");
    if (input.outcome === "reopened") {
      if (d.status !== "refused") throw conflict("Only a refused dispute can be opened again.");
    } else if (d.status !== "open") throw conflict(`${d.number} is already settled.`);
    await audit(tx, actor, `dispute.${input.outcome}`, "purchase_order", d.purchase_order_id, {
      number: d.number,
      note: input.note,
    });
    const move = (status: string, extra: Partial<Dispute>, note = input.note) =>
      base.setStatus(tx, "supplier_disputes", id, status, note, { answer: input.note, ...extra });
    switch (input.outcome) {
      case "reopened":
        return move("open", {});
      case "refused":
        if (!input.note) throw invalid("Write what the supplier answered.", [{ path: "note", message: "Needed" }]);
        return move("refused", {});
      case "not_billed": {
        const line = await base.lock(tx, "po_lines", d.po_line_id),
          billed = (await purchasing.billsFor(tx, d.po_line_id)).reduce((n, b) => n + b.quantity, 0);
        if (billed > line.accepted)
          throw conflict("A bill charges these units. Ask for a credit note or a replacement instead.");
        return move("closed", { outcome: "not_billed", closed_at: new Date() });
      }
      case "credit":
        return move("agreed", await credit(tx, actor, d, input.amount_minor ?? d.amount_minor, input.note));
      case "replacement":
        return move("agreed", await replacement(tx, actor, d));
    }
  });
}
/** A credit note on the bill that charges these units. It is tied to the bill's difference, so nothing is credited twice. */
async function credit(tx: Tx, actor: Actor, d: Dispute, amount: number, note: string): Promise<Partial<Dispute>> {
  const [charged] = await purchasing.billsFor(tx, d.po_line_id);
  if (!charged)
    throw conflict("No bill charges these units yet. Enter the supplier's bill first, or settle this as not billed.");
  let bill = await base.lock(tx, "supplier_bills", charged.id, "Bill");
  if (bill.status === "submitted") bill = await matchBill(tx, bill.id, true);
  if (amount > bill.total_minor) throw invalid("The credit is larger than the whole bill.");
  const differences = (await base.list(tx, "match_exceptions", { bill_id: bill.id, po_line_id: d.po_line_id })).filter(
      (e) => e.status !== "superseded" && (e.type === "price") === (d.reason === "price"),
    ),
    settled = differences.find((e) => e.credit_id),
    difference = differences.find((e) => e.status === "open" && !e.credit_id);
  if (settled && !difference) {
    const c = await base.find(tx, "supplier_credits", { id: settled.credit_id! });
    throw conflict(`${c!.number} already credits the difference on these units. It is not credited twice.`);
  }
  if (settled && difference && amount > difference.difference_minor)
    throw conflict(`Only ${difference.difference_minor / 100} ${d.currency} of the difference is not credited yet.`);
  const c = await base.insert(tx, "supplier_credits", {
    number: await base.nextNumber(tx, "SCN"),
    supplier_id: d.supplier_id,
    bill_id: bill.id,
    currency: d.currency,
    amount_minor: amount,
    reason: note || `${d.number}: ${d.quantity} ${d.reason.replace("_", " ")}`,
    created_by: actor.userId,
  });
  if (difference) {
    // The credit settles the units of this dispute. Other units on the same line stay an open difference.
    const mine = d.reason === "price" ? difference.difference_minor : d.quantity * charged.unit_cost_minor,
      settles = Math.min(difference.difference_minor, Math.max(amount, mine)),
      rest = difference.difference_minor - settles;
    await base.update(tx, "match_exceptions", difference.id, {
      difference_minor: settles,
      credit_id: c.id,
      resolution: "credit",
      resolution_note: c.reason,
    });
    if (rest > 0)
      await base.insert(tx, "match_exceptions", {
        bill_id: bill.id,
        po_line_id: difference.po_line_id,
        type: difference.type,
        expected: difference.expected,
        actual: difference.actual,
        difference_minor: rest,
      });
  }
  return { outcome: "credit", credit_id: c.id, match_exception_id: difference?.id ?? null };
}
/** A free order for the same units. They come into stock at the cost you already paid. */
async function replacement(tx: Tx, actor: Actor, d: Dispute): Promise<Partial<Dispute>> {
  if (!d.receipt_line_id) throw conflict("Only damaged, wrong or missing units can be replaced.");
  const line = await base.lock(tx, "po_lines", d.po_line_id),
    from = await base.lock(tx, "purchase_orders", d.purchase_order_id),
    counted = (await base.find(tx, "receipt_lines", { id: d.receipt_line_id }))!,
    receipt = (await base.find(tx, "receipts", { id: counted.receipt_id }))!,
    run = await base.find(tx, "landed_cost_runs", { shipment_id: receipt.shipment_id, status: "final" });
  if (run?.absorb_losses)
    throw conflict(
      "The cost of these units is already spread over the good ones, so a replacement would be counted twice. Ask for a credit note.",
    );
  for (const b of await purchasing.billsFor(tx, d.po_line_id)) {
    const all = (await base.list(tx, "match_exceptions", { bill_id: b.id, po_line_id: d.po_line_id })).filter(
        (e) => e.status !== "superseded" && e.type !== "price",
      ),
      left = all.filter((e) => !e.credit_id).reduce((n, e) => n + e.difference_minor, 0);
    if (all.some((e) => e.credit_id) && left < d.quantity * b.unit_cost_minor)
      throw conflict("A credit note already covers these units. They cannot be replaced for free as well.");
  }
  const goods = from.total_minor - from.tax_cost_minor - from.tax_recoverable_minor;
  const po = await base.insert(tx, "purchase_orders", {
    number: await base.nextNumber(tx, "RPL"),
    kind: "replacement",
    supplier_id: from.supplier_id,
    warehouse_id: from.warehouse_id,
    currency: from.currency,
    fx_rate: from.fx_rate,
    fx_date: from.fx_date,
    notes: `Free replacement for ${from.number}, ${d.number}`,
    created_by: actor.userId,
  });
  await putLines(tx, po, [
    {
      variant_id: line.variant_id,
      quantity: d.quantity,
      unit_cost_minor: withTax(line.unit_cost_minor, from.tax_cost_minor, goods),
    },
  ]);
  await base.update(tx, "purchase_orders", po.id, { total_minor: 0 });
  await base.setStatus(tx, "purchase_orders", po.id, "accepted", d.number);
  // From here on the original bill may charge these units, so a waiting difference disappears.
  await base.update(tx, "supplier_disputes", d.id, { outcome: "replacement", replacement_order_id: po.id });
  for (const b of await purchasing.billsFor(tx, d.po_line_id)) {
    const bill = await base.lock(tx, "supplier_bills", b.id, "Bill");
    if (bill.status === "on_hold") await matchBill(tx, bill.id, true);
  }
  return { outcome: "replacement", replacement_order_id: po.id };
}
