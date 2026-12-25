import type { Moment, Term } from "@alankara/shared/utilities/buying";
import { termsText } from "@alankara/shared/utilities/buying";
import * as base from "@/repositories/base";
import { orderMoney } from "@/repositories/purchasing";
import type { Tx } from "@/repositories/db";
import { allocate } from "@/utilities/money";
import { invalid } from "@/utilities/errors";
import { localDay } from "@alankara/shared/utilities/dates";
import { today } from "./common";

export type Part = Term & {
  amount_minor: number;
  left_minor: number;
  /** The day the moment was reached, or null while it is still ahead. */
  since: string | null;
  state: "paid" | "due" | "later";
};
/** What each part comes to now. A credit lowers the last parts first; payments fill the first ones. */
export function schedule(
  terms: Term[],
  o: { total: number; credited: number; paid: number; reached: Partial<Record<Moment, string | null>>; today: string },
): Part[] {
  if (!terms.length || o.total <= 0) return [];
  const amounts = allocate(
    o.total,
    terms.map((t) => t.percent_bp),
  );
  let credit = Math.min(o.credited, o.total);
  for (let i = amounts.length - 1; i >= 0 && credit > 0; i--) {
    const off = Math.min(credit, amounts[i]!);
    amounts[i]! -= off;
    credit -= off;
  }
  let paid = o.paid;
  return terms.map((t, i) => {
    const amount = amounts[i]!,
      used = Math.min(paid, amount),
      since = t.due_when === "date" ? (t.due_on! <= o.today ? t.due_on : null) : (o.reached[t.due_when] ?? null);
    paid -= used;
    return {
      ...t,
      amount_minor: amount,
      left_minor: amount - used,
      since,
      state: used === amount ? "paid" : since ? "due" : "later",
    };
  });
}
export async function scheduleOf(tx: Tx, po: base.Row<"purchase_orders">) {
  const terms = (await base.list(tx, "payment_terms", { purchase_order_id: po.id }, "sort")) as unknown as Term[];
  if (!terms.length) return [];
  const m = await orderMoney(tx, po.id),
    on = (d: Date | null) => d && localDay(d);
  return schedule(
    terms.map(({ label, due_when, due_on, percent_bp }) => ({ label, due_when, due_on, percent_bp })),
    {
      total: po.total_minor,
      credited: m.credited,
      paid: m.paid,
      reached: {
        confirmed: on(m.confirmed),
        dispatched: on(m.dispatched),
        delivered: on(m.delivered),
        inspected: on(m.inspected),
      },
      today: today(),
    },
  );
}
/** Replaces the schedule. Returns the header fields that repeat it for the supplier and the PDF. */
export async function putTerms(tx: Tx, poId: string, terms: Term[]) {
  if (terms.length && terms.reduce((n, t) => n + t.percent_bp, 0) !== 10_000)
    throw invalid("The parts of the payment must add up to 100%.", [
      { path: "terms", message: "The parts must add up to 100%." },
    ]);
  for (const old of await base.list(tx, "payment_terms", { purchase_order_id: poId }))
    await base.remove(tx, "payment_terms", old.id);
  for (const [sort, t] of terms.entries())
    await base.insert(tx, "payment_terms", {
      ...t,
      due_on: t.due_when === "date" ? t.due_on : null,
      purchase_order_id: poId,
      sort,
    });
  return base.update(tx, "purchase_orders", poId, {
    payment_terms: termsText(terms),
    advance_bp: terms.filter((t) => t.due_when === "confirmed").reduce((n, t) => n + t.percent_bp, 0),
  });
}
