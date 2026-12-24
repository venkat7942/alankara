import * as base from "@/repositories/base";
import type { Tx } from "@/repositories/db";
import * as stock from "@/repositories/stock";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict } from "@/utilities/errors";
import { queue } from "./common";

/** Asks for the current free quantity to be sent to Shopify. Requests for the same product collapse into the one that is waiting. */
export async function announce(tx: Tx, variantId: string) {
  const mapped = await base.find(tx, "integration_mappings", {
    provider: "shopify",
    entity: "inventory_item",
    internal_id: variantId,
  });
  if (
    !mapped ||
    (await base.find(tx, "outbox", { type: "inventory.push", status: "pending", payload: { variant_id: variantId } }))
  )
    return;
  await queue(tx, "shopify", "inventory.push", `inventory:${variantId}:${crypto.randomUUID()}`, {
    variant_id: variantId,
  });
}
/** Takes units off the shelf, oldest lots first, and returns exactly which ones went. */
export async function take(
  tx: Tx,
  actor: Actor,
  p: {
    variantId: string;
    warehouseId: string;
    binId?: string | null;
    quantity: number;
    type: "sale" | "adjustment" | "write_off" | "transfer_out";
    key: string;
    referenceType: string;
    referenceId: string | null;
    reason?: string;
  },
) {
  await stock.lockStock(tx, p.variantId, p.warehouseId);
  const taken: (stock.LotStock & { quantity: number })[] = [];
  let left = p.quantity;
  for (const lot of await stock.fifo(tx, p.variantId, p.warehouseId, p.binId ?? null)) {
    if (!left) break;
    const quantity = Math.min(left, lot.on_hand);
    await stock.move(tx, {
      idempotency_key: `${p.key}:${lot.lot_id}:${lot.bin_id}`,
      variant_id: p.variantId,
      warehouse_id: p.warehouseId,
      bin_id: lot.bin_id,
      lot_id: lot.lot_id,
      quantity: -quantity,
      type: p.type,
      unit_cost_minor: lot.unit_cost_minor,
      reference_type: p.referenceType,
      reference_id: p.referenceId,
      reason: p.reason,
      actor_id: actor.userId,
    });
    taken.push({ ...lot, quantity });
    left -= quantity;
  }
  if (left) throw conflict(`Only ${p.quantity - left} in stock, ${p.quantity} needed.`);
  return taken;
}
/** Reserves as much as is free, up to `wanted`. Returns how many units were held. */
export async function reserve(
  tx: Tx,
  p: {
    orderLineId: string;
    variantId: string;
    warehouseId: string;
    wanted: number;
    expiresAt?: Date | null;
    allOrNothing?: boolean;
  },
) {
  const s = await stock.lockStock(tx, p.variantId, p.warehouseId);
  if (p.allOrNothing && s.available < p.wanted) throw conflict(`Only ${s.available} left.`);
  const quantity = Math.min(p.wanted, Math.max(0, s.available));
  await base.insert(tx, "reservations", {
    order_line_id: p.orderLineId,
    variant_id: p.variantId,
    warehouse_id: p.warehouseId,
    quantity,
    wanted: p.wanted,
    expires_at: p.expiresAt ?? null,
  });
  return quantity;
}
/** New stock goes to waiting orders first, oldest first. */
export async function fillShortages(tx: Tx, variantId: string, warehouseId: string) {
  let free = (await stock.lockStock(tx, variantId, warehouseId)).available;
  for (const r of await stock.shortReservations(tx, variantId, warehouseId)) {
    if (free <= 0) break;
    const add = Math.min(free, r.wanted - r.quantity);
    await base.update(tx, "reservations", r.id, { quantity: r.quantity + add });
    free -= add;
    if (r.quantity + add === r.wanted) {
      const lines = await base.list(tx, "order_lines", { order_id: r.order_id });
      const holds = await base.list(tx, "reservations", { order_line_id: lines.map((l) => l.id) });
      const order = await base.find(tx, "orders", { id: r.order_id });
      if (order?.exception.startsWith("Short of stock") && holds.every((h) => h.quantity === h.wanted))
        await base.update(tx, "orders", r.order_id, { exception: "" });
    }
  }
}
