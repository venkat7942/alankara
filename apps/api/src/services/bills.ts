import type { BillInput } from "@/validators/purchasing";
import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import { write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { percentOf, toUsdMinor } from "@/utilities/money";
import { addDays } from "@alankara/shared/utilities/dates";
import { audit, business, rateFor, recordFinancial, requireOwnerOr, requireRole, today } from "./common";

export const submit = (actor: Actor, input: BillInput) => write(actor, (tx) => submitIn(tx, actor, input));
/** `paidAt` is the rate of a purchase that was already paid. Without it the rate of the day from Settings counts. */
export async function submitIn(tx: Tx, actor: Actor, input: BillInput, paidAt?: { rate: string; date: string }) {
  const { lines, ...header } = input;
  const po = await base.lock(tx, "purchase_orders", input.purchase_order_id);
  requireOwnerOr(actor, po.supplier_id, "finance", "procurement");
  if (["draft", "approved", "sent", "rejected", "cancelled", "closed"].includes(po.status))
    throw conflict("A bill can be added after the order is accepted.");
  if (po.kind === "replacement") throw conflict("A replacement is free, so it has no bill.");
  if (
    await base.find(tx, "supplier_bills", {
      supplier_id: po.supplier_id,
      supplier_invoice_number: input.supplier_invoice_number,
    })
  )
    throw conflict(`Bill ${input.supplier_invoice_number} was already entered.`);
  const poLines = await base.list(tx, "po_lines", { purchase_order_id: po.id });
  if (lines.some((l) => !poLines.some((p) => p.id === l.po_line_id)))
    throw invalid("Every bill line must belong to this purchase order.");
  const supplier = (await base.find(tx, "suppliers", { id: po.supplier_id }))!;
  const fx = paidAt ?? (await rateFor(tx, po.currency, input.invoice_date));
  const due = input.due_date ?? addDays(input.invoice_date, supplier.payment_terms_days);
  const bill = await base.insert(tx, "supplier_bills", {
    ...header,
    due_date: due,
    supplier_id: po.supplier_id,
    currency: po.currency,
    number: await base.nextNumber(tx, "BILL"),
    total_minor: lines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, input.other_charges_minor),
    fx_rate: fx.rate,
    fx_date: fx.date,
    created_by: actor.userId,
  });
  for (const l of lines) await base.insert(tx, "supplier_bill_lines", { ...l, bill_id: bill.id });
  await audit(tx, actor, "supplier_bill.submitted", "supplier_bill", bill.id, {
    number: bill.number,
    total_minor: bill.total_minor,
  });
  await matchBill(tx, bill.id, false);
  return (await base.find(tx, "supplier_bills", { id: bill.id }))!;
}

/**
 * Three-way match: what we ordered, what we accepted, what we are billed.
 * Until the goods are counted a bill just waits, unless `force` asks to check it now.
 */
export async function matchBill(tx: Tx, billId: string, force: boolean) {
  const bill = await base.lock(tx, "supplier_bills", billId, "Bill");
  if (!["submitted", "on_hold"].includes(bill.status)) throw conflict("This bill is already past matching.");
  const { settings } = await business(tx);
  const lines = await base.list(tx, "supplier_bill_lines", { bill_id: billId });
  const poLines = await base.list(tx, "po_lines", { id: lines.map((l) => l.po_line_id) });
  const settled = (await base.list(tx, "match_exceptions", { bill_id: billId })).filter(
    (e) => e.status === "resolved" || (e.status === "open" && e.credit_id),
  );
  const found: {
    po_line_id: string | null;
    type: string;
    expected: string;
    actual: string;
    difference_minor: number;
  }[] = [];
  let waiting = false;
  for (const l of lines) {
    const p = poLines.find((x) => x.id === l.po_line_id)!;
    const elsewhere = await purchasing.billedElsewhere(tx, l.po_line_id, billId);
    if (p.received + p.missing < Math.min(p.quantity, elsewhere + l.quantity)) waiting = true; // more goods can still arrive
    // Units that are being replaced for free are paid for with this bill.
    const billable = Math.max(0, p.accepted + (await purchasing.replacedUnits(tx, p.id)) - elsewhere);
    const over = l.quantity - billable;
    if (over > 0 && over > percentOf(billable, settings.matchQuantityToleranceBp))
      found.push({
        po_line_id: p.id,
        type: "quantity",
        expected: `${billable} accepted`,
        actual: `${l.quantity} billed`,
        difference_minor: over * l.unit_cost_minor,
      });
    const priceGap = l.unit_cost_minor - p.unit_cost_minor;
    if (priceGap > 0 && priceGap > percentOf(p.unit_cost_minor, settings.matchPriceToleranceBp))
      found.push({
        po_line_id: p.id,
        type: "price",
        expected: String(p.unit_cost_minor),
        actual: String(l.unit_cost_minor),
        difference_minor: priceGap * Math.min(l.quantity, billable),
      });
  }
  const po = (await base.find(tx, "purchase_orders", { id: bill.purchase_order_id }))!,
    tax = po.tax_cost_minor + po.tax_recoverable_minor,
    charges = Math.max(0, tax && tax - (await purchasing.chargesElsewhere(tx, po.id, billId)));
  if (bill.other_charges_minor > charges)
    found.push({
      po_line_id: null,
      type: "other_charges",
      expected: String(charges),
      actual: String(bill.other_charges_minor),
      difference_minor: bill.other_charges_minor - charges,
    });
  if (waiting && !force && bill.status === "submitted") return bill;
  await purchasing.supersedeOpen(tx, billId);
  // What was credited or accepted before is settled. Only the rest is a new difference.
  for (const f of found)
    f.difference_minor -= settled
      .filter((s) => s.type === f.type && s.po_line_id === f.po_line_id)
      .reduce((n, s) => n + s.difference_minor, 0);
  const real = found.filter((f) => f.difference_minor > settings.matchAmountToleranceMinor);
  for (const f of real) await base.insert(tx, "match_exceptions", { ...f, bill_id: billId });
  return settleHold(tx, billId);
}
/** On hold while anything is open, matched when nothing is. */
async function settleHold(tx: Tx, billId: string) {
  const bill = await base.lock(tx, "supplier_bills", billId, "Bill");
  const open = await base.list(tx, "match_exceptions", { bill_id: billId, status: "open" });
  const next = open.length ? "on_hold" : "matched";
  if (bill.status === next) return bill;
  return base.setStatus(
    tx,
    "supplier_bills",
    billId,
    next,
    open.length ? `${open.length} differences to resolve` : "Order, accepted goods and bill agree",
  );
}
export function rematch(actor: Actor, id: string) {
  requireRole(actor, "finance", "procurement");
  return write(actor, async (tx) => {
    const row = await matchBill(tx, id, true);
    await audit(tx, actor, "supplier_bill.matched", "supplier_bill", id, { result: row.status });
    return row;
  });
}
/** A difference ends in one of two ways: a credit note that someone approves, or a written acceptance. */
export function resolve(actor: Actor, exceptionId: string, input: { resolution: "credit" | "accepted"; note: string }) {
  requireRole(actor, "finance");
  return write(actor, async (tx) => {
    const e = await base.lock(tx, "match_exceptions", exceptionId, "Difference");
    const bill = await base.lock(tx, "supplier_bills", e.bill_id, "Bill");
    if (e.status !== "open" || e.credit_id) throw conflict("This difference is already being handled.");
    if (bill.status !== "on_hold") throw conflict("This bill is not on hold.");
    await audit(tx, actor, `match_exception.${input.resolution}`, "supplier_bill", bill.id, {
      type: e.type,
      difference_minor: e.difference_minor,
      note: input.note,
    });
    if (input.resolution === "credit") {
      const credit = await base.insert(tx, "supplier_credits", {
        number: await base.nextNumber(tx, "SCN"),
        supplier_id: bill.supplier_id,
        bill_id: bill.id,
        currency: bill.currency,
        amount_minor: e.difference_minor,
        reason: input.note,
        created_by: actor.userId,
      });
      await base.update(tx, "match_exceptions", e.id, {
        credit_id: credit.id,
        resolution: "credit",
        resolution_note: input.note,
      });
      // Every dispute about these units ends with this credit too.
      const about = e.po_line_id
        ? await base.list(tx, "supplier_disputes", { po_line_id: e.po_line_id, status: "open" }, "created_at")
        : [];
      for (const dispute of about.filter((d) => (d.reason === "price") === (e.type === "price")))
        await base.setStatus(tx, "supplier_disputes", dispute.id, "agreed", credit.number, {
          outcome: "credit",
          credit_id: credit.id,
          match_exception_id: e.id,
        });
      return { bill_id: bill.id, credit_id: credit.id, status: "waiting for credit approval" };
    }
    await base.update(tx, "match_exceptions", e.id, {
      status: "resolved",
      resolution: "accepted",
      resolution_note: input.note,
      resolved_by: actor.userId,
      resolved_at: new Date(),
    });
    const settled = await settleHold(tx, bill.id);
    return { bill_id: bill.id, status: settled.status };
  });
}
const creditEvent = (tx: Tx, bill: base.Row<"supplier_bills">, c: base.Row<"supplier_credits">) =>
  recordFinancial(tx, {
    type: "supplier.credit.created",
    sourceType: "supplier_credit",
    sourceId: c.id,
    key: c.id,
    currency: c.currency,
    amount: c.amount_minor,
    rate: bill.fx_rate,
    lines: [{ description: c.reason, amount_minor: c.amount_minor }],
    refs: { credit: c.number, bill: bill.number, supplier_invoice: bill.supplier_invoice_number },
  });

export function decideCredit(actor: Actor, id: string, approve: boolean) {
  requireRole(actor, "finance");
  return write(actor, async (tx) => {
    const c = await base.lock(tx, "supplier_credits", id, "Credit");
    const bill = await base.lock(tx, "supplier_bills", c.bill_id, "Bill");
    if (approve && c.created_by === actor.userId && (await business(tx)).settings.separateApprover)
      throw conflict("Someone else must approve a credit you created.");
    // On a bill that is already approved, what does not fit waits for the next bill or comes back as money.
    const booked = ["approved", "partially_paid", "paid"].includes(bill.status),
      here = Math.min(c.amount_minor, owed(bill));
    if (approve && !booked && here < c.amount_minor)
      throw conflict("The credit is larger than what is still owed on the bill.");
    if (approve) {
      const given = await base.list(tx, "supplier_credits", { bill_id: bill.id, status: "approved" });
      if (c.amount_minor + given.reduce((n, x) => n + x.amount_minor, 0) > bill.total_minor)
        throw conflict("The credits of a bill cannot be larger than the bill itself.");
    }
    await base.setStatus(
      tx,
      "supplier_credits",
      id,
      approve ? "approved" : "void",
      "",
      approve ? { approved_by: actor.userId, approved_at: new Date() } : {},
    );
    await audit(tx, actor, approve ? "supplier_credit.approved" : "supplier_credit.voided", "supplier_bill", bill.id, {
      credit: c.number,
      amount_minor: c.amount_minor,
    });
    const linked = await base.find(tx, "match_exceptions", { credit_id: id });
    if (approve) {
      const updated = here ? await spendCredit(tx, actor, c.id, bill, here) : bill;
      if (booked) {
        await creditEvent(tx, bill, c);
        await settlePaid(tx, updated);
      }
    }
    for (const dispute of await base.list(tx, "supplier_disputes", { credit_id: id }))
      await base.setStatus(
        tx,
        "supplier_disputes",
        dispute.id,
        approve ? "closed" : "open",
        c.number,
        approve ? { closed_at: new Date() } : { outcome: "", credit_id: null, match_exception_id: null },
      );
    if (linked) {
      await base.update(
        tx,
        "match_exceptions",
        linked.id,
        approve
          ? { status: "resolved", resolved_by: actor.userId, resolved_at: new Date() }
          : { credit_id: null, resolution: null },
      );
      if (bill.status === "on_hold") await (approve ? settleHold(tx, bill.id) : matchBill(tx, bill.id, true));
    }
    return { id, bill_id: bill.id, left_minor: approve ? c.amount_minor - here : 0 };
  });
}
async function spendCredit(tx: Tx, actor: Actor, creditId: string, bill: base.Row<"supplier_bills">, amount: number) {
  await base.insert(tx, "supplier_credit_uses", {
    credit_id: creditId,
    bill_id: bill.id,
    amount_minor: amount,
    created_by: actor.userId,
  });
  return base.increment(tx, "supplier_bills", bill.id, { credited_minor: amount });
}
/** The supplier paid a credit back to you. This writes it down; it moves no money. */
export function returnMoney(
  actor: Actor,
  creditId: string,
  input: { idempotency_key: string; amount_minor: number; reference: string; used_on: string },
) {
  requireRole(actor, "finance");
  return write(actor, async (tx) => {
    const c = await base.lock(tx, "supplier_credits", creditId, "Credit");
    const before = await base.find(tx, "supplier_credit_uses", { idempotency_key: input.idempotency_key });
    if (before) return before;
    const free =
      (await purchasing.freeCredits(tx, { supplier: c.supplier_id })).find((x) => x.id === creditId)?.free ?? 0;
    if (input.amount_minor > free) throw conflict(`Only ${free / 100} ${c.currency} of this credit is unused.`);
    const fx = await rateFor(tx, c.currency, input.used_on),
      row = await base.insert(tx, "supplier_credit_uses", { ...input, credit_id: creditId, created_by: actor.userId });
    await recordFinancial(tx, {
      type: "supplier.refund.received",
      sourceType: "supplier_credit",
      sourceId: creditId,
      key: row.id,
      date: input.used_on,
      currency: c.currency,
      amount: input.amount_minor,
      rate: fx.rate,
      refs: { credit: c.number, bank_reference: input.reference },
    });
    await audit(tx, actor, "supplier_credit.money_returned", "supplier_bill", c.bill_id, {
      credit: c.number,
      amount_minor: input.amount_minor,
      reference: input.reference,
    });
    return row;
  });
}
/** A credit that is not tied to a difference, for example after goods are sent back. */
export function addCredit(
  actor: Actor,
  billId: string,
  input: { amount_minor: number; reason: string; return_id: string | null },
) {
  requireRole(actor, "finance", "procurement");
  return write(actor, async (tx) => {
    const bill = await base.lock(tx, "supplier_bills", billId, "Bill");
    if (bill.status === "rejected") throw conflict("A rejected bill cannot take a credit.");
    const c = await base.insert(tx, "supplier_credits", {
      ...input,
      number: await base.nextNumber(tx, "SCN"),
      supplier_id: bill.supplier_id,
      bill_id: billId,
      currency: bill.currency,
      created_by: actor.userId,
    });
    await audit(tx, actor, "supplier_credit.created", "supplier_bill", billId, {
      credit: c.number,
      amount_minor: c.amount_minor,
    });
    return c;
  });
}
const owed = (b: base.Row<"supplier_bills">) => b.total_minor - b.credited_minor - b.paid_minor;
async function settlePaid(tx: Tx, bill: base.Row<"supplier_bills">) {
  const next = owed(bill) === 0 ? "paid" : bill.paid_minor > 0 ? "partially_paid" : bill.status;
  return next === bill.status ? bill : base.setStatus(tx, "supplier_bills", bill.id, next);
}
/** Uses a payment against a bill and reports the exchange difference between the two dates. */
async function allocate(
  tx: Tx,
  bill: base.Row<"supplier_bills">,
  paymentId: string,
  amount: number,
  paymentRate: string,
) {
  const row = await base.insert(tx, "payment_allocations", {
    payment_id: paymentId,
    bill_id: bill.id,
    amount_minor: amount,
  });
  await exchangeDifference(
    tx,
    bill,
    amount,
    paymentRate,
    { type: "payment_allocation", id: row.id },
    { payment_id: paymentId },
  );
  return base.increment(tx, "supplier_bills", bill.id, { paid_minor: amount });
}
async function exchangeDifference(
  tx: Tx,
  bill: base.Row<"supplier_bills">,
  amount: number,
  rate: string,
  source: { type: string; id: string },
  refs: object,
) {
  const difference = toUsdMinor(amount, rate) - toUsdMinor(amount, bill.fx_rate);
  if (difference)
    await recordFinancial(tx, {
      type: "foreign_exchange.adjustment",
      sourceType: source.type,
      sourceId: source.id,
      key: source.id,
      currency: "USD",
      amount: difference,
      lines: [
        {
          description: "Positive means more dollars were paid than the bill was recorded at",
          amount_minor: difference,
        },
      ],
      refs: {
        bill: bill.number,
        ...refs,
        bill_rate: bill.fx_rate,
        payment_rate: rate,
        original_currency: bill.currency,
        original_amount_minor: amount,
      },
    });
}
export function approve(actor: Actor, id: string) {
  requireRole(actor, "finance");
  return write(actor, async (tx) => {
    let bill = await base.lock(tx, "supplier_bills", id, "Bill");
    await base.lock(tx, "purchase_orders", bill.purchase_order_id);
    if (bill.created_by === actor.userId && (await business(tx)).settings.separateApprover)
      throw conflict("Someone else must approve a bill you entered.");
    bill = await base.setStatus(tx, "supplier_bills", id, "approved", "", {
      approved_by: actor.userId,
      approved_at: new Date(),
    });
    const lines = await base.list(tx, "supplier_bill_lines", { bill_id: id });
    for (const l of lines) await base.increment(tx, "po_lines", l.po_line_id, { billed: l.quantity });
    const po = (await base.find(tx, "purchase_orders", { id: bill.purchase_order_id }))!;
    await recordFinancial(tx, {
      type: "supplier.bill.created",
      sourceType: "supplier_bill",
      sourceId: id,
      key: id,
      date: bill.invoice_date,
      currency: bill.currency,
      amount: bill.total_minor,
      rate: bill.fx_rate,
      lines: [
        ...lines.map((l) => ({
          po_line_id: l.po_line_id,
          quantity: l.quantity,
          unit_cost_minor: l.unit_cost_minor,
          amount_minor: l.quantity * l.unit_cost_minor,
        })),
        ...(po.tax_recoverable_minor && bill.other_charges_minor === po.tax_cost_minor + po.tax_recoverable_minor
          ? [
              { description: "Tax to claim back", amount_minor: po.tax_recoverable_minor },
              ...(po.tax_cost_minor ? [{ description: "Tax in the cost", amount_minor: po.tax_cost_minor }] : []),
            ]
          : bill.other_charges_minor
            ? [{ description: "Other charges", amount_minor: bill.other_charges_minor }]
            : []),
      ],
      refs: {
        bill: bill.number,
        supplier_invoice: bill.supplier_invoice_number,
        purchase_order: po.number,
        due_date: bill.due_date,
        supplier_id: bill.supplier_id,
      },
    });
    for (const c of await base.list(tx, "supplier_credits", { bill_id: id, status: "approved" }))
      await creditEvent(tx, bill, c);
    for (const a of await purchasing.freeAdvances(tx, bill.purchase_order_id)) {
      const amount = Math.min(a.free, owed(bill));
      if (amount > 0) bill = await allocate(tx, bill, a.id, amount, a.fx_rate);
    }
    // Two bills approved at the same moment must not both use the same credit.
    await base.lockAll(tx, "supplier_credits", { supplier_id: bill.supplier_id, status: "approved" });
    for (const c of await purchasing.freeCredits(tx, { supplier: bill.supplier_id, currency: bill.currency })) {
      const amount = Math.min(c.free, owed(bill));
      if (amount <= 0) continue;
      bill = await spendCredit(tx, actor, c.id, bill, amount);
      const use = (await base.find(tx, "supplier_credit_uses", { credit_id: c.id, bill_id: bill.id }))!;
      await exchangeDifference(
        tx,
        bill,
        amount,
        c.fx_rate,
        { type: "supplier_credit_use", id: use.id },
        { credit: c.number },
      );
    }
    await audit(tx, actor, "supplier_bill.approved", "supplier_bill", id, {
      total_minor: bill.total_minor,
      credited_minor: bill.credited_minor,
      advance_used_minor: bill.paid_minor,
    });
    return settlePaid(tx, bill);
  });
}
export function reject(actor: Actor, id: string, note: string) {
  requireRole(actor, "finance");
  return write(actor, async (tx) => {
    await base.lock(tx, "supplier_bills", id, "Bill");
    if ((await base.list(tx, "supplier_credits", { bill_id: id, status: "approved" })).length)
      throw conflict("This bill has an approved credit. It cannot be rejected.");
    await audit(tx, actor, "supplier_bill.rejected", "supplier_bill", id, { note });
    return base.setStatus(tx, "supplier_bills", id, "rejected", note);
  });
}
export type PaymentInput = {
  idempotency_key: string;
  purchase_order_id: string | null;
  bill_id: string | null;
  amount_minor: number;
  method: string;
  reference: string;
  paid_on: string;
  fx_rate: string | null;
};
/** Writes down a payment you already made at your bank. This never sends money. */
export const recordPayment = (actor: Actor, input: PaymentInput) =>
  write(actor, (tx) => recordPaymentIn(tx, actor, input));
export async function recordPaymentIn(tx: Tx, actor: Actor, input: PaymentInput) {
  requireRole(actor, "finance");
  await base.advisoryLock(tx, `payment:${input.idempotency_key}`);
  const before = await base.find(tx, "supplier_payments", { idempotency_key: input.idempotency_key });
  if (before) return before;
  if (input.paid_on > addDays(today(), 1)) throw invalid("Record a payment after it is made, not before.");
  const bill = input.bill_id ? await base.lock(tx, "supplier_bills", input.bill_id, "Bill") : null;
  const poId = bill?.purchase_order_id ?? input.purchase_order_id;
  if (!poId) throw invalid("Choose a purchase order or a bill.");
  const po = await base.lock(tx, "purchase_orders", poId);
  if (bill) {
    if (!["approved", "partially_paid"].includes(bill.status))
      throw conflict("Approve the bill before you record a payment for it.");
    if (input.amount_minor > owed(bill)) throw conflict(`Only ${owed(bill) / 100} ${bill.currency} is still owed.`);
  } else {
    if (["draft", "approved", "sent", "rejected", "cancelled", "closed"].includes(po.status))
      throw conflict("Record an advance after the supplier accepts the order.");
    if ((await purchasing.advancesTotal(tx, poId)) + input.amount_minor > po.total_minor)
      throw conflict("Advances cannot be more than the order total.");
  }
  const fx =
    input.fx_rate && po.currency !== "USD"
      ? { rate: input.fx_rate, date: input.paid_on }
      : await rateFor(tx, po.currency, input.paid_on);
  const usd = toUsdMinor(input.amount_minor, fx.rate);
  const row = await base.insert(tx, "supplier_payments", {
    number: await base.nextNumber(tx, "PAY"),
    kind: bill ? "bill" : "advance",
    supplier_id: po.supplier_id,
    purchase_order_id: poId,
    bill_id: bill?.id ?? null,
    currency: po.currency,
    amount_minor: input.amount_minor,
    fx_rate: fx.rate,
    fx_date: fx.date,
    base_minor: usd,
    method: input.method,
    reference: input.reference,
    paid_on: input.paid_on,
    idempotency_key: input.idempotency_key,
    recorded_by: actor.userId,
  });
  await recordFinancial(tx, {
    type: bill ? "supplier.payment.recorded" : "supplier.advance.recorded",
    sourceType: "supplier_payment",
    sourceId: row.id,
    key: row.id,
    date: input.paid_on,
    currency: po.currency,
    amount: input.amount_minor,
    rate: fx.rate,
    usd,
    refs: {
      payment: row.number,
      purchase_order: po.number,
      bill: bill?.number ?? null,
      method: input.method,
      bank_reference: input.reference,
    },
  });
  if (bill) await settlePaid(tx, await allocate(tx, bill, row.id, input.amount_minor, fx.rate));
  await audit(
    tx,
    actor,
    bill ? "supplier_payment.recorded" : "supplier_advance.recorded",
    bill ? "supplier_bill" : "purchase_order",
    bill?.id ?? poId,
    { payment: row.number, amount_minor: input.amount_minor, currency: po.currency, reference: input.reference },
  );
  return row;
}
export function createReturn(
  actor: Actor,
  input: { purchase_order_id: string; reason: string; lines: { po_line_id: string; quantity: number }[] },
) {
  requireRole(actor, "warehouse", "procurement");
  return write(actor, async (tx) => {
    const po = await base.lock(tx, "purchase_orders", input.purchase_order_id);
    const row = await base.insert(tx, "supplier_returns", {
      number: await base.nextNumber(tx, "RTS"),
      supplier_id: po.supplier_id,
      purchase_order_id: po.id,
      reason: input.reason,
      created_by: actor.userId,
    });
    for (const l of input.lines) {
      const p = await base.lock(tx, "po_lines", l.po_line_id);
      const left = p.damaged + p.rejected - (await purchasing.returnedSoFar(tx, p.id));
      if (p.purchase_order_id !== po.id || l.quantity > left)
        throw conflict(`Only ${Math.max(0, left)} damaged or rejected units of ${p.description} can go back.`);
      await base.insert(tx, "supplier_return_lines", { return_id: row.id, ...l });
    }
    await audit(tx, actor, "supplier_return.requested", "supplier_return", row.id, {
      number: row.number,
      reason: input.reason,
    });
    return row;
  });
}
export function moveReturn(
  actor: Actor,
  id: string,
  status: "approved" | "cancelled" | "sent_back" | "disposed" | "closed",
  tracking: string,
) {
  requireRole(actor, "warehouse", "procurement");
  return write(actor, async (tx) => {
    await base.lock(tx, "supplier_returns", id);
    await audit(tx, actor, `supplier_return.${status}`, "supplier_return", id, { date: today() });
    return base.setStatus(tx, "supplier_returns", id, status, "", tracking ? { tracking_number: tracking } : {});
  });
}
