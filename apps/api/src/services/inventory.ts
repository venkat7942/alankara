import * as base from "@/repositories/base";
import * as stock from "@/repositories/stock";
import { write } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, invalid, notFound } from "@/utilities/errors";
import { audit, recordFinancial, requireRole } from "./common";
import { announce, fillShortages, take } from "./stock";

export type AdjustInput = {
  idempotency_key: string;
  variant_id: string;
  bin_id: string;
  quantity: number;
  reason: string;
  write_off: boolean;
  unit_cost_minor: number | null;
};
/** Corrects a count, or writes off units that can no longer be sold. */
export function adjust(actor: Actor, input: AdjustInput) {
  requireRole(actor, "warehouse");
  return write(actor, async (tx) => {
    await base.advisoryLock(tx, `adjust:${input.idempotency_key}`);
    if (await base.find(tx, "audit_events", { entity_type: "stock_adjustment", entity_id: input.idempotency_key }))
      return { repeated: true };
    const bin = await base.find(tx, "bins", { id: input.bin_id });
    if (!bin) throw notFound("Bin");
    if (input.write_off && input.quantity > 0)
      throw invalid("A write-off takes units away. Enter a negative quantity.");
    let value = 0;
    if (input.quantity < 0) {
      const taken = await take(tx, actor, {
        variantId: input.variant_id,
        warehouseId: bin.warehouse_id,
        binId: bin.id,
        quantity: -input.quantity,
        type: input.write_off ? "write_off" : "adjustment",
        key: `adjust:${input.idempotency_key}`,
        referenceType: "adjustment",
        referenceId: null,
        reason: input.reason,
      });
      value = -Math.round(taken.reduce((n, t) => n + t.quantity * Number(t.unit_cost_minor), 0));
    } else {
      const cost =
        input.unit_cost_minor != null
          ? String(input.unit_cost_minor)
          : (await stock.currentCost(tx, input.variant_id)).cost;
      if (cost === null) throw invalid("This product has no cost yet. Enter the cost per unit.");
      const lot = await base.insert(tx, "lots", {
        variant_id: input.variant_id,
        batch_number: "Adjustment",
        unit_cost_minor: cost,
        cost_status: "final",
      });
      await stock.lockStock(tx, input.variant_id, bin.warehouse_id);
      await stock.move(tx, {
        idempotency_key: `adjust:${input.idempotency_key}`,
        variant_id: input.variant_id,
        warehouse_id: bin.warehouse_id,
        bin_id: bin.id,
        lot_id: lot.id,
        quantity: input.quantity,
        type: "adjustment",
        unit_cost_minor: cost,
        reference_type: "adjustment",
        reference_id: null,
        reason: input.reason,
        actor_id: actor.userId,
      });
      await fillShortages(tx, input.variant_id, bin.warehouse_id);
      value = Math.round(input.quantity * Number(cost));
    }
    await recordFinancial(tx, {
      type: input.write_off ? "inventory.written_off" : "inventory.adjusted",
      sourceType: "variant",
      sourceId: input.variant_id,
      key: input.idempotency_key,
      currency: "USD",
      amount: value,
      lines: [{ variant_id: input.variant_id, quantity: input.quantity, amount_minor: value }],
      refs: { reason: input.reason },
    });
    await audit(
      tx,
      actor,
      input.write_off ? "stock.written_off" : "stock.adjusted",
      "stock_adjustment",
      input.idempotency_key,
      { variant_id: input.variant_id, quantity: input.quantity, reason: input.reason, value_minor: value },
    );
    await announce(tx, input.variant_id);
    return { repeated: false, value_minor: value };
  });
}
/** Stock you already had before using this app. Each line becomes a batch with its own cost, so it can be traced. */
export function openingStock(
  actor: Actor,
  productId: string,
  input: {
    idempotency_key: string;
    bin_id: string;
    in_books: boolean;
    lines: { variant_id: string; quantity: number; unit_cost_minor: number }[];
  },
) {
  requireRole(actor, "warehouse");
  return write(actor, async (tx) => {
    await base.advisoryLock(tx, `opening:${input.idempotency_key}`);
    if (await base.find(tx, "audit_events", { entity_type: "opening_stock", entity_id: input.idempotency_key }))
      return { repeated: true };
    const bin = await base.find(tx, "bins", { id: input.bin_id });
    if (!bin) throw notFound("Bin");
    const variants = await base.list(tx, "variants", { product_id: productId }, "id");
    for (const l of [...input.lines].sort((a, b) => a.variant_id.localeCompare(b.variant_id))) {
      const v = variants.find((x) => x.id === l.variant_id);
      if (!v) throw notFound("Variant");
      const lot = await base.insert(tx, "lots", {
        variant_id: v.id,
        batch_number: "Opening stock",
        unit_cost_minor: String(l.unit_cost_minor),
        cost_status: "final",
      });
      await stock.lockStock(tx, v.id, bin.warehouse_id);
      await stock.move(tx, {
        idempotency_key: `opening:${input.idempotency_key}:${v.id}`,
        variant_id: v.id,
        warehouse_id: bin.warehouse_id,
        bin_id: bin.id,
        lot_id: lot.id,
        quantity: l.quantity,
        type: "opening",
        unit_cost_minor: String(l.unit_cost_minor),
        reference_type: "opening_stock",
        reference_id: null,
        reason: "Stock from before this app",
        actor_id: actor.userId,
      });
      await fillShortages(tx, v.id, bin.warehouse_id);
      // Books already counts these goods when the owner says so. Sending them again would count their value twice.
      if (!input.in_books)
        await recordFinancial(tx, {
          type: "inventory.adjusted",
          sourceType: "variant",
          sourceId: v.id,
          key: `opening:${input.idempotency_key}:${v.id}`,
          currency: "USD",
          amount: l.quantity * l.unit_cost_minor,
          lines: [{ variant_id: v.id, quantity: l.quantity, amount_minor: l.quantity * l.unit_cost_minor }],
          refs: { reason: "Opening stock" },
        });
      await announce(tx, v.id);
    }
    await audit(tx, actor, "stock.opened", "opening_stock", input.idempotency_key, {
      product_id: productId,
      in_books: input.in_books,
      lines: input.lines,
    });
    return { repeated: false };
  });
}
export function transfer(
  actor: Actor,
  input: { idempotency_key: string; variant_id: string; from_bin_id: string; to_bin_id: string; quantity: number },
) {
  requireRole(actor, "warehouse");
  return write(actor, async (tx) => {
    await base.advisoryLock(tx, `transfer:${input.idempotency_key}`);
    if (await base.find(tx, "audit_events", { entity_type: "stock_transfer", entity_id: input.idempotency_key }))
      return { repeated: true };
    const [from, to] = [
      await base.find(tx, "bins", { id: input.from_bin_id }),
      await base.find(tx, "bins", { id: input.to_bin_id }),
    ];
    if (!from || !to || from.id === to.id) throw invalid("Choose two different bins.");
    const same = from.warehouse_id === to.warehouse_id;
    // Lock warehouses in a fixed order so two opposite transfers cannot block each other.
    for (const w of [...new Set([from.warehouse_id, to.warehouse_id])].sort())
      await stock.lockStock(tx, input.variant_id, w);
    const lots = await stock.fifo(tx, input.variant_id, from.warehouse_id, from.id);
    let left = input.quantity;
    for (const lot of lots) {
      if (!left) break;
      const quantity = Math.min(left, lot.on_hand);
      const common = {
        variant_id: input.variant_id,
        lot_id: lot.lot_id,
        unit_cost_minor: lot.unit_cost_minor,
        reference_type: "transfer",
        reference_id: null,
        actor_id: actor.userId,
      };
      await stock.move(tx, {
        ...common,
        idempotency_key: `transfer:${input.idempotency_key}:${lot.lot_id}:in`,
        warehouse_id: to.warehouse_id,
        bin_id: to.id,
        quantity,
        type: "transfer_in",
      });
      await stock.move(tx, {
        ...common,
        idempotency_key: `transfer:${input.idempotency_key}:${lot.lot_id}:out`,
        warehouse_id: from.warehouse_id,
        bin_id: from.id,
        quantity: -quantity,
        type: "transfer_out",
      });
      left -= quantity;
    }
    if (left) throw conflict(`Only ${input.quantity - left} units are in that bin.`);
    await audit(tx, actor, "stock.transferred", "stock_transfer", input.idempotency_key, {
      variant_id: input.variant_id,
      from: from.code,
      to: to.code,
      quantity: input.quantity,
    });
    if (!same) {
      await fillShortages(tx, input.variant_id, to.warehouse_id);
      await announce(tx, input.variant_id);
    }
    return { repeated: false };
  });
}
