import * as base from "@/repositories/base";
import * as purchasing from "@/repositories/purchasing";
import * as catalog from "@/repositories/catalog";
import * as stock from "@/repositories/stock";
import { read, write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { allocate, toUsdMinor, unitCost, withTax } from "@/utilities/money";
import { audit, business, queue, recordFinancial, requireRole } from "./common";
import { analyse, suggestPrice } from "./pricing-math";

type Computed = {
  lot_id: string;
  variant_id: string;
  quantity: number;
  purchase_minor: number;
  allocated: Record<string, number>;
  expenses_minor: number;
  total_minor: number;
  unit_cost_minor: string;
};
/** Shares each expense over the accepted units. Every expense is fully shared out, to the cent. */
export function computeLanded(
  rows: purchasing.ShipmentLot[],
  costs: {
    id: string;
    type: string;
    base_minor: number;
    allocation: string;
    manual_shares: Record<string, number> | null;
  }[],
  absorbLosses: boolean,
): Computed[] {
  const lots = rows.filter((r) => r.accepted > 0);
  if (!lots.length) throw invalid("No accepted units to cost yet. Receive the shipment first.");
  const paid = (r: purchasing.ShipmentLot, units: number) =>
    toUsdMinor(withTax(units * r.unit_cost_minor, r.tax_cost_minor, r.goods_minor), r.fx_rate);
  const purchase = lots.map((l) => paid(l, l.accepted));
  if (absorbLosses) {
    const lost = rows.reduce((n, r) => n + paid(r, r.lost), 0);
    if (lost)
      allocate(lost, purchase).forEach((x, i) => {
        purchase[i]! += x;
      });
  }
  const weights: Record<string, number[]> = {
    quantity: lots.map((l) => l.accepted),
    weight: lots.map((l) => l.accepted * l.weight_g),
    value: purchase,
  };
  const out = lots.map((l, i): Computed => ({
    lot_id: l.lot_id,
    variant_id: l.variant_id,
    quantity: l.accepted,
    purchase_minor: purchase[i]!,
    allocated: {},
    expenses_minor: 0,
    total_minor: 0,
    unit_cost_minor: "0",
  }));
  for (const c of costs) {
    let by = weights[c.allocation];
    if (c.allocation === "manual") {
      // Shares are given per order line; a line received in several counts is split by its units.
      by = lots.map((l) => {
        const units = lots.filter((x) => x.po_line_id === l.po_line_id).reduce((n, x) => n + x.accepted, 0);
        return Math.round(((c.manual_shares?.[l.po_line_id] ?? 0) * 1e6 * l.accepted) / units);
      });
    }
    const parts = allocate(c.base_minor, by!);
    if (parts.reduce((a, b) => a + b, 0) !== c.base_minor) throw new Error("allocation does not reconcile");
    parts.forEach((x, i) => {
      out[i]!.allocated[c.type] = (out[i]!.allocated[c.type] ?? 0) + x;
      out[i]!.expenses_minor += x;
    });
  }
  for (const o of out) {
    o.total_minor = o.purchase_minor + o.expenses_minor;
    o.unit_cost_minor = unitCost(o.total_minor, o.quantity);
  }
  return out;
}
export function runLandedCost(actor: Actor, shipmentId: string, input: { finalize: boolean; absorb_losses: boolean }) {
  requireRole(actor, "finance", "procurement");
  return write(actor, async (tx) => {
    const shipment = await base.lock(tx, "shipments", shipmentId);
    if (await base.find(tx, "landed_cost_runs", { shipment_id: shipmentId, status: "final" }))
      throw conflict("Landed cost is already final for this shipment.");
    if (input.finalize && shipment.status !== "inspected")
      throw conflict("Finish receiving the whole shipment before you finalize its cost.");
    const costs = await base.list(tx, "shipment_costs", { shipment_id: shipmentId, voided: false }, "created_at");
    const rows = await purchasing.shipmentLots(tx, shipmentId);
    const lines = computeLanded(rows, costs, input.absorb_losses);
    const sum = (k: "purchase_minor" | "expenses_minor" | "total_minor") => lines.reduce((n, l) => n + l[k], 0);
    await purchasing.supersedeEstimates(tx, shipmentId);
    const status = input.finalize ? "final" : "estimated";
    const run = await base.insert(tx, "landed_cost_runs", {
      shipment_id: shipmentId,
      status,
      absorb_losses: input.absorb_losses,
      purchase_minor: sum("purchase_minor"),
      expenses_minor: sum("expenses_minor"),
      total_minor: sum("total_minor"),
      snapshot: { costs, received: rows },
      created_by: actor.userId,
    });
    let revaluation = 0;
    for (const l of lines) {
      await base.insert(tx, "landed_cost_lines", { ...l, run_id: run.id });
      const lot = await base.lock(tx, "lots", l.lot_id);
      if (input.finalize)
        revaluation +=
          l.total_minor -
          Math.round(
            Number(
              (await base.find(tx, "inventory_movements", { lot_id: l.lot_id, type: "receipt" }))!.unit_cost_minor,
            ) * l.quantity,
          );
      await stock.setLotCost(tx, lot.id, l.unit_cost_minor, status);
    }
    if (revaluation)
      await recordFinancial(tx, {
        type: "inventory.adjusted",
        sourceType: "landed_cost_run",
        sourceId: run.id,
        key: run.id,
        currency: "USD",
        amount: revaluation,
        lines: lines.map((l) => ({
          variant_id: l.variant_id,
          quantity: l.quantity,
          unit_cost_minor: l.unit_cost_minor,
          total_minor: l.total_minor,
        })),
        refs: { shipment: shipment.number, reason: "landed cost finalized" },
      });
    await audit(tx, actor, `landed_cost.${status}`, "shipment", shipmentId, {
      total_minor: run.total_minor,
      absorb_losses: input.absorb_losses,
    });
    return { ...run, lines };
  });
}
type Assumptions = {
  price_minor?: number;
  target_margin_bp?: number;
  discount_bp?: number;
  fee_bp?: number;
  fee_fixed_minor?: number;
  shipping_minor?: number;
};
async function evaluate(tx: Tx, variantId: string, a: Assumptions) {
  const { settings } = await business(tx);
  const { cost, final } = await stock.currentCost(tx, variantId);
  if (cost === null) return null;
  const inputs = {
    landedMinor: Number(cost),
    feeBp: a.fee_bp ?? settings.channelFeeBp,
    feeFixedMinor: a.fee_fixed_minor ?? settings.channelFeeFixedMinor,
    shippingMinor: a.shipping_minor ?? settings.domesticShippingMinor,
    discountBp: a.discount_bp ?? 0,
  };
  const targetMarginBp = a.target_margin_bp ?? settings.targetMarginBp;
  const suggested = suggestPrice({ ...inputs, targetMarginBp });
  return {
    landed_cost_minor: cost,
    cost_status: final ? "final" : "estimated",
    target_margin_bp: targetMarginBp,
    suggested_price_minor: suggested,
    inputs,
    result: analyse({ ...inputs, priceMinor: a.price_minor ?? suggested }),
  };
}
export function quotePrice(actor: Actor, variantId: string, a: Assumptions) {
  requireRole(actor, "sales", "finance", "auditor");
  return read(actor, (tx) => evaluate(tx, variantId, a));
}
/** Sets the selling price and keeps a snapshot of the cost and margin it was based on. */
export function setPrice(actor: Actor, variantId: string, input: { price_minor: number; reason: string }) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const v = await base.lock(tx, "variants", variantId);
    const e = await recordPrice(tx, actor, v, input);
    await resync(tx, v.product_id);
    return { variant_id: variantId, price_minor: input.price_minor, ...e };
  });
}
/** The one way a selling price changes: checked against the lowest price, kept in the history and audited. */
export async function recordPrice(
  tx: Tx,
  actor: Actor,
  v: base.Row<"variants">,
  input: { price_minor: number; reason: string },
) {
  if (v.min_price_minor && input.price_minor < v.min_price_minor && !input.reason)
    throw invalid(`This is below your lowest price for ${v.sku}. Write the reason, or raise the price.`);
  const e = await evaluate(tx, v.id, { price_minor: input.price_minor });
  await base.update(tx, "variants", v.id, { price_minor: input.price_minor });
  await base.insert(tx, "price_history", {
    variant_id: v.id,
    price_minor: input.price_minor,
    currency: v.price_currency,
    landed_cost_minor: e?.landed_cost_minor ?? null,
    cost_status: e?.cost_status ?? null,
    contribution_minor: e?.result.contributionMinor ?? null,
    contribution_margin_bp: e?.result.contributionMarginBp ?? null,
    inputs: e?.inputs ?? {},
    reason: input.reason,
    set_by: actor.userId,
  });
  await audit(tx, actor, "price.changed", "product", v.product_id, {
    sku: v.sku,
    before_minor: v.price_minor,
    after_minor: input.price_minor,
    reason: input.reason,
  });
  return e;
}
/** Keeps Shopify in step. A product with published versions waits for Publish Changes instead. */
export async function resync(tx: Tx, productId: string) {
  const linked = await base.find(tx, "integration_mappings", {
    provider: "shopify",
    entity: "product",
    internal_id: productId,
  });
  if (linked && !(await catalog.live(tx, "product", productId)))
    await queue(tx, "shopify", "product.publish", `product:${productId}:${crypto.randomUUID()}`, {
      product_id: productId,
    });
}
