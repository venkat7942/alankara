import type { QuickPurchaseInput } from "@/validators/purchasing";
import * as base from "@/repositories/base";
import { moveDocuments, upsertSupplierProduct } from "@/repositories/purchasing";
import { write } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { goodsTotal } from "@alankara/shared/utilities/buying";
import { formatMoney } from "@alankara/shared/utilities/money";
import { invalid, notFound } from "@/utilities/errors";
import { recordPaymentIn, submitIn } from "./bills";
import { audit, rateFor, requireRole } from "./common";
import { details } from "./config";
import { finish, madeFrom } from "./drafts";
import { createWithVariant } from "./products";
import { putLines } from "./purchase-orders";
import { createIn } from "./shipments";
import { addIn, usable } from "./suppliers";

/**
 * Something already bought in a shop. One step makes the order, the bill, the payment and, when you carry the goods
 * yourself, the shipment. It all happens or none of it does.
 */
export function create(actor: Actor, input: QuickPurchaseInput) {
  requireRole(actor, "procurement");
  if (input.payment) requireRole(actor, "finance");
  return write(actor, async (tx) => {
    const before = await madeFrom(tx, actor, input.draft_id);
    if (before) {
      const po = (await base.find(tx, "purchase_orders", { id: before }))!;
      return { id: po.id, number: po.number, repeated: true };
    }
    const goods = goodsTotal(input.lines),
      total = goods + input.tax_cost_minor + input.tax_recoverable_minor;
    if (total !== input.total_minor)
      throw invalid(
        `The products and the tax come to ${formatMoney(total, input.currency)}, and the bill says ${formatMoney(input.total_minor, input.currency)}.`,
        [{ path: "total_minor", message: "Does not agree with the lines" }],
      );
    if (input.payment && input.payment.amount_minor > total)
      throw invalid("You cannot have paid more than the bill.", [
        { path: "payment.amount_minor", message: "More than the bill" },
      ]);
    if (!input.supplier_id && !input.shop)
      throw invalid("Choose where you bought it.", [{ path: "supplier_id", message: "Needed" }]);
    const supplier = input.supplier_id
      ? await usable(tx, input.supplier_id)
      : await addIn(tx, actor, {
          draft_id: null,
          details: undefined,
          name: input.shop!.name,
          legal_name: "",
          contact_name: "",
          email: "",
          phone: input.shop!.phone,
          address: { city: input.shop!.place },
          country: "IN",
          tax_registration: "",
          payment_terms: "",
          payment_terms_days: 0,
          default_currency: input.currency,
        });
    // The same product twice on one bill becomes one line, as long as the price is the same.
    const lines = new Map<string, { variant_id: string; quantity: number; unit_cost_minor: number }>();
    for (const [i, l] of input.lines.entries()) {
      if (!l.variant_id && !l.name)
        throw invalid("Name every product.", [{ path: `lines.${i}.name`, message: "Enter a name" }]);
      if (l.variant_id && !(await base.find(tx, "variants", { id: l.variant_id }))) throw notFound("Product");
      const id = l.variant_id ?? (await createWithVariant(tx, actor, { name: l.name, category_id: l.category_id })).id,
        same = lines.get(id);
      if (same && same.unit_cost_minor !== l.unit_cost_minor)
        throw invalid("The same product is on the bill twice at different prices. Use the average price on one line.", [
          { path: `lines.${i}.unit_cost_minor`, message: "Another line has a different price" },
        ]);
      if (same) same.quantity += l.quantity;
      else lines.set(id, { variant_id: id, quantity: l.quantity, unit_cost_minor: l.unit_cost_minor });
    }
    const warehouse = await base.find(tx, "warehouses", { id: input.warehouse_id });
    if (!warehouse) throw notFound("Warehouse");
    const fx =
      input.fx_rate && input.currency !== "USD"
        ? { rate: input.fx_rate, date: input.invoice_date }
        : await rateFor(tx, input.currency, input.invoice_date);
    const po = await putLines(
      tx,
      await base.insert(tx, "purchase_orders", {
        number: await base.nextNumber(tx, "DP"),
        kind: "direct",
        supplier_id: supplier.id,
        warehouse_id: warehouse.id,
        currency: input.currency,
        fx_rate: fx.rate,
        fx_date: fx.date,
        tax_cost_minor: input.tax_cost_minor,
        tax_recoverable_minor: input.tax_recoverable_minor,
        notes: input.notes,
        details: await details(tx, "purchase_order", input.details ?? {}, {}, input.details !== undefined),
        created_by: actor.userId,
      }),
      [...lines.values()],
    );
    for (const l of lines.values()) {
      const known = await base.find(tx, "supplier_products", { supplier_id: supplier.id, variant_id: l.variant_id });
      await upsertSupplierProduct(tx, {
        supplier_id: supplier.id,
        variant_id: l.variant_id,
        supplier_sku: "",
        currency: input.currency,
        unit_cost_minor: l.unit_cost_minor,
        moq: known?.moq ?? 1,
        lead_time_days: known?.lead_time_days ?? 0,
      });
    }
    for (const step of ["accepted", "in_procurement", "ready_to_ship"])
      await base.setStatus(tx, "purchase_orders", po.id, step, "Bought in the shop");
    const poLines = await base.list(tx, "po_lines", { purchase_order_id: po.id });
    const bill = await submitIn(
      tx,
      actor,
      {
        purchase_order_id: po.id,
        supplier_invoice_number: input.invoice_number || po.number,
        invoice_date: input.invoice_date,
        due_date: input.invoice_date,
        other_charges_minor: input.tax_cost_minor + input.tax_recoverable_minor,
        note: "",
        lines: poLines.map((l) => ({ po_line_id: l.id, quantity: l.quantity, unit_cost_minor: l.unit_cost_minor })),
      },
      fx,
    );
    // Recorded on the order. It pays the bill as soon as the goods are counted and the bill is approved.
    if (input.payment)
      await recordPaymentIn(tx, actor, {
        ...input.payment,
        idempotency_key: `quick:${po.id}`,
        purchase_order_id: po.id,
        bill_id: null,
        fx_rate: input.fx_rate,
      });
    const shipment = input.carried_by
      ? await createIn(tx, actor, {
          draft_id: null,
          carried_by: input.carried_by,
          details: undefined,
          origin: "",
          origin_country: "IN",
          carrier: "",
          tracking_number: "",
          airway_bill: "",
          cartons: 0,
          weight_g: 0,
          customs_classification: "",
          expected_at: null,
          lines: poLines.map((l) => ({ po_line_id: l.id, quantity: l.quantity })),
        })
      : null;
    if (input.draft_id)
      await moveDocuments(tx, { type: "draft", id: input.draft_id }, { type: "supplier_bill", id: bill.id });
    await finish(tx, input.draft_id, po.id);
    await audit(tx, actor, "purchase_order.quick_purchase", "purchase_order", po.id, {
      number: po.number,
      total_minor: total,
      bill: bill.number,
      shipment: shipment?.number ?? null,
    });
    return { id: po.id, number: po.number, bill_id: bill.id, shipment_id: shipment?.id ?? null, repeated: false };
  });
}
