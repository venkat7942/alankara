import type { ChannelOrder } from "@/integrations/types";
import * as base from "@/repositories/base";
import * as sales from "@/repositories/sales";
import * as stock from "@/repositories/stock";
import { write, type Tx } from "@/repositories/db";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { conflict, invalid } from "@/utilities/errors";
import { formatMoney } from "@alankara/shared/utilities/money";
import { practiceRefund } from "./checkout";
import { trackLink } from "./guest";
import { audit, business, defaultWarehouse, email, queue, recordFinancial, requireRole } from "./common";
import { announce, fillShortages, reserve, take } from "./stock";

const PAYMENT_OPEN = ["received", "payment_pending"];

/**
 * Brings one order in line with what the sales channel says now. Safe to run any number of times, in any order:
 * an older copy is ignored, and stock, invoices and events are each written once.
 */
export async function syncChannelOrder(
  tx: Tx,
  o: ChannelOrder,
  channel: "shopify" | "practice" = "shopify",
): Promise<{ id: string; created: boolean; ignored?: boolean }> {
  const who = channel === "shopify" ? "Shopify" : "the practice checkout";
  await base.advisoryLock(tx, `order:${channel}:${o.externalId}`);
  let order = await base.find(tx, "orders", { channel, external_id: o.externalId });
  if (order?.external_updated_at && order.external_updated_at > new Date(o.updatedAt))
    return { id: order.id, created: false, ignored: true };
  const created = !order;
  const totals = {
    subtotal_minor: o.subtotal,
    discount_minor: o.discount,
    shipping_minor: o.shipping,
    tax_minor: o.tax,
    total_minor: o.total,
    payment_status: o.financialStatus,
    external_updated_at: new Date(o.updatedAt),
    shipping_address: o.address,
    billing_address: o.billing,
    shipping_method: o.shippingMethod,
  };
  if (!order) {
    const customer = o.customer.email
      ? ((await sales.customerByEmail(tx, o.customer.email)) ?? (await base.insert(tx, "customers", o.customer)))
      : await base.insert(tx, "customers", { ...o.customer, email: null });
    const mapped = await base.find(tx, "integration_mappings", { provider: "shopify", entity: "location" });
    const warehouseId = mapped?.internal_id ?? (await defaultWarehouse(tx)).id;
    order = await base.insert(tx, "orders", {
      ...totals,
      number: await base.nextNumber(tx, "SO"),
      channel,
      external_id: o.externalId,
      external_name: o.name,
      customer_id: customer.id,
      warehouse_id: warehouseId,
      currency: o.currency,
      placed_at: new Date(o.placedAt),
    });
    await base.insertOnce(tx, "integration_mappings", {
      provider: channel,
      entity: "order",
      internal_id: order.id,
      external_id: o.externalId,
    });
    await audit(tx, SYSTEM, "order.imported", "order", order.id, { from: who, name: o.name });
  } else order = await base.update(tx, "orders", order.id, totals);

  const problems: string[] = [];
  const existing = await base.lockAll(tx, "order_lines", { order_id: order.id });
  for (const l of [...o.lines].sort((a, b) => a.externalId.localeCompare(b.externalId))) {
    const removed = l.quantity - l.currentQuantity;
    const old = existing.find((x) => x.external_id === l.externalId);
    if (!old) {
      const variantId = await sales.variantFor(tx, l.variantExternalId, l.sku);
      const line = await base.insert(tx, "order_lines", {
        order_id: order.id,
        variant_id: variantId,
        external_id: l.externalId,
        sku: l.sku,
        title: l.title,
        quantity: l.quantity,
        unit_price_minor: l.unitPrice,
        discount_minor: l.discount,
        tax_minor: l.tax,
        cancelled: removed,
      });
      if (!variantId) {
        problems.push(`No Alankara product matches ${l.sku || l.title}`);
        continue;
      }
      if (o.cancelledAt || !l.currentQuantity) continue;
      const held = await reserve(tx, {
        orderLineId: line.id,
        variantId,
        warehouseId: order.warehouse_id,
        wanted: l.currentQuantity,
      });
      if (held < l.currentQuantity) problems.push(`Short of stock: ${l.currentQuantity - held} of ${l.sku}`);
    } else {
      // Units taken off the order after they were already shipped come back through a return, not here.
      const cancelled = Math.min(removed, l.quantity - old.fulfilled);
      if (l.quantity !== old.quantity || cancelled !== old.cancelled) {
        await base.update(tx, "order_lines", old.id, {
          quantity: l.quantity,
          cancelled,
          discount_minor: l.discount,
          tax_minor: l.tax,
        });
        await setHold(tx, order, old, l.quantity - cancelled - old.fulfilled);
      }
    }
  }
  if (created && problems.length)
    order = await base.update(tx, "orders", order.id, {
      exception: problems.sort((a) => (a.startsWith("No Alankara") ? -1 : 1)).join(". "),
    });

  if (o.cancelledAt) {
    if (!["cancelled", "shipped", "delivered", "closed"].includes(order.status))
      order = await releaseAndCancel(tx, order, `Cancelled in ${who}`);
    else if (order.status !== "cancelled")
      await base.update(tx, "orders", order.id, { exception: `Cancelled in ${who} after it was shipped` });
  } else if (["paid", "partially_refunded"].includes(o.financialStatus) && PAYMENT_OPEN.includes(order.status)) {
    order = await base.setStatus(tx, "orders", order.id, "payment_confirmed", `Payment confirmed by ${who}`, {
      invoice_number: await base.nextNumber(tx, "INV"),
    });
    const lines = await base.list(tx, "order_lines", { order_id: order.id });
    await recordFinancial(tx, {
      type: "sales.invoice.created",
      sourceType: "order",
      sourceId: order.id,
      key: order.id,
      date: o.placedAt.slice(0, 10),
      currency: o.currency,
      amount: o.total,
      lines: [
        ...lines.map((l) => ({
          sku: l.sku,
          title: l.title,
          quantity: l.quantity,
          unit_price_minor: l.unit_price_minor,
          discount_minor: l.discount_minor,
          tax_minor: l.tax_minor,
          amount_minor: l.quantity * l.unit_price_minor - l.discount_minor,
        })),
        { title: "Shipping", amount_minor: o.shipping },
        { title: "Tax", amount_minor: o.tax },
      ],
      refs: { invoice: order.invoice_number, order: order.number, channel_order: o.name },
    });
    if ((await business(tx)).settings.customerEmails === "alankara")
      await email(
        tx,
        `order-confirmed:${order.id}`,
        o.customer.email,
        `Order ${o.name || order.number} confirmed`,
        [
          `Thank you for your order. Your invoice number is ${order.invoice_number} and the total is ${formatMoney(o.total, o.currency)}.`,
          "We will write again when it ships.",
        ],
        await trackLink(tx, order.id),
      );
  } else if (order.status === "received") order = await base.setStatus(tx, "orders", order.id, "payment_pending");

  if (o.paid > order.paid_minor) {
    await recordFinancial(tx, {
      type: "customer.payment.received",
      sourceType: "order",
      sourceId: order.id,
      key: `${order.id}:${o.paid}`,
      currency: o.currency,
      amount: o.paid - order.paid_minor,
      refs: { order: order.number, channel_order: o.name, invoice: order.invoice_number },
    });
    await base.update(tx, "orders", order.id, { paid_minor: o.paid });
  }
  if (o.fees > order.fees_minor) {
    await recordFinancial(tx, {
      type: "shopify.fee.recorded",
      sourceType: "order",
      sourceId: order.id,
      key: `${order.id}:${o.fees}`,
      currency: o.currency,
      amount: o.fees - order.fees_minor,
      refs: { order: order.number, channel_order: o.name },
    });
    await base.update(tx, "orders", order.id, { fees_minor: o.fees });
  }
  for (const p of o.payments) await sales.savePayment(tx, order.id, channel, o.currency, p);
  if (o.checkoutId) await sales.closeCheckout(tx, o.checkoutId, order.id, o.paid > 0);
  for (const r of o.refunds) await completeRefund(tx, order, r.externalId, r.amount, who);
  for (const r of o.returns) {
    if (await base.find(tx, "customer_returns", { external_id: r.externalId })) continue;
    const lines = await base.list(tx, "order_lines", { order_id: order.id });
    const ret = await base.insert(tx, "customer_returns", {
      number: await base.nextNumber(tx, "RET"),
      order_id: order.id,
      reason: r.reason,
      external_id: r.externalId,
    });
    for (const l of r.lines) {
      const line = lines.find((x) => x.external_id === l.externalLineId);
      if (line)
        await base.insertOnce(tx, "customer_return_lines", {
          return_id: ret.id,
          order_line_id: line.id,
          quantity: l.quantity,
        });
    }
    await base.update(tx, "orders", order.id, { return_status: "requested" });
  }
  return { id: order.id, created };
}
/** Sets how many units an order line still holds, giving back or taking more as needed. */
async function setHold(tx: Tx, order: base.Row<"orders">, line: base.Row<"order_lines">, wanted: number) {
  if (!line.variant_id) return;
  const hold = await base.find(tx, "reservations", { order_line_id: line.id });
  if (!hold) {
    if (wanted > 0)
      await reserve(tx, { orderLineId: line.id, variantId: line.variant_id, warehouseId: order.warehouse_id, wanted });
    return;
  }
  await stock.lockStock(tx, line.variant_id, order.warehouse_id);
  await base.update(tx, "reservations", hold.id, { quantity: Math.min(hold.quantity, wanted), wanted });
  await fillShortages(tx, line.variant_id, order.warehouse_id);
  await announce(tx, line.variant_id);
}
async function releaseAndCancel(tx: Tx, order: base.Row<"orders">, note: string) {
  for (const f of await base.list(tx, "fulfillments", { order_id: order.id, status: "packed" }))
    await base.setStatus(tx, "fulfillments", f.id, "cancelled", note);
  const lines = await base.lockAll(tx, "order_lines", { order_id: order.id });
  for (const l of [...lines].sort((a, b) => (a.variant_id ?? "").localeCompare(b.variant_id ?? ""))) {
    await setHold(tx, order, l, 0);
    await base.update(tx, "order_lines", l.id, { cancelled: l.quantity - l.fulfilled });
  }
  await audit(tx, SYSTEM, "order.cancelled", "order", order.id, { note });
  return base.setStatus(tx, "orders", order.id, "cancelled", note, { exception: "" });
}
/** Gives back stock held by orders that were never paid in time. Used by channels that set an expiry. */
export function expireHolds() {
  return write(SYSTEM, async (tx) => {
    const ids = await stock.expiredHolds(tx);
    for (const id of ids) {
      const o = await base.lock(tx, "orders", id);
      if (PAYMENT_OPEN.includes(o.status) && o.payment_status === "pending")
        await releaseAndCancel(tx, o, "Not paid in time");
    }
    return ids.length;
  });
}
export function rematchLines(actor: Actor, id: string) {
  requireRole(actor, "sales", "fulfillment");
  return write(actor, async (tx) => {
    const order = await base.lock(tx, "orders", id);
    if (["shipped", "delivered", "closed", "cancelled"].includes(order.status))
      throw conflict("This order is already finished.");
    const problems: string[] = [];
    for (const l of await base.lockAll(tx, "order_lines", { order_id: id })) {
      let line = l;
      if (!line.variant_id) {
        const v = await sales.variantFor(tx, null, line.sku);
        if (!v) {
          problems.push(`No Alankara product matches ${line.sku || line.title}`);
          continue;
        }
        line = await base.update(tx, "order_lines", l.id, { variant_id: v });
      }
      await setHold(tx, order, line, line.quantity - line.cancelled - line.fulfilled);
      const hold = await base.find(tx, "reservations", { order_line_id: line.id });
      if (hold && hold.quantity < hold.wanted)
        problems.push(`Short of stock: ${hold.wanted - hold.quantity} of ${line.sku}`);
    }
    await audit(tx, actor, "order.rechecked", "order", id, { problems });
    return base.update(tx, "orders", id, { exception: problems.join(". ") });
  });
}

const STEPS = {
  picking: ["sales", "fulfillment"],
  packing: ["fulfillment"],
  ready_to_ship: ["fulfillment"],
  payment_confirmed: ["fulfillment"],
  closed: ["sales", "fulfillment"],
} as const;
export function step(actor: Actor, id: string, status: keyof typeof STEPS, note: string) {
  requireRole(actor, ...STEPS[status]);
  return write(actor, async (tx) => {
    const order = await base.lock(tx, "orders", id);
    if (status === "payment_confirmed" && order.status !== "picking")
      throw conflict("Only the payment company can confirm a payment.");
    if (status === "picking" && order.exception.startsWith("No Alankara"))
      throw conflict("Match every line to a product first.");
    if (status === "closed" && !["none", "completed"].includes(order.return_status))
      throw conflict("Finish the open return first.");
    await audit(tx, actor, `order.${status}`, "order", id, { note });
    return base.setStatus(tx, "orders", id, status, note);
  });
}
/** Asks Shopify to cancel and refund. The order here changes when Shopify confirms. */
export function requestCancel(actor: Actor, id: string, note: string) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const order = await base.lock(tx, "orders", id);
    if (
      ["shipped", "delivered", "closed", "cancelled"].includes(order.status) ||
      order.fulfillment_status !== "unfulfilled"
    )
      throw conflict("Part of this order has shipped. Use a return instead.");
    await audit(tx, actor, "order.cancel_requested", "order", id, { note });
    if (order.channel === "practice")
      return practiceRefund(
        tx,
        order,
        { id: crypto.randomUUID(), amount: order.paid_minor - order.refunded_minor },
        true,
      );
    if (order.channel !== "shopify") return releaseAndCancel(tx, order, note);
    await queue(tx, "shopify", "order.cancel", `cancel:${id}`, { order_id: id, external_id: order.external_id, note });
    return base.update(tx, "orders", id, { exception: "Cancellation sent to Shopify, waiting for its answer" });
  });
}

/** The customer asked to cancel and you decided to send it anyway. */
export function keepOrder(actor: Actor, id: string, note: string) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const order = await base.lock(tx, "orders", id);
    if (!order.cancel_requested_at) throw conflict("Nobody asked to cancel this order.");
    await audit(tx, actor, "order.cancel_declined", "order", id, { reason: order.cancel_reason, note });
    return base.update(tx, "orders", id, { cancel_requested_at: null });
  });
}
/** Packs some or all of the held units into one parcel. */
export function pack(actor: Actor, orderId: string, input: { lines: { order_line_id: string; quantity: number }[] }) {
  requireRole(actor, "fulfillment");
  return write(actor, async (tx) => {
    const order = await base.lock(tx, "orders", orderId);
    if (!["packing", "ready_to_ship", "shipped"].includes(order.status))
      throw conflict("Move the order to packing first.");
    const lines = input.lines.filter((l) => l.quantity > 0);
    if (!lines.length) throw invalid("Choose what goes in this parcel.");
    const f = await base.insert(tx, "fulfillments", {
      number: await base.nextNumber(tx, "PKG"),
      order_id: orderId,
      created_by: actor.userId,
    });
    const packed = await sales.packedNotShipped(tx, orderId);
    for (const l of lines) {
      const line = await base.lock(tx, "order_lines", l.order_line_id);
      if (line.order_id !== orderId) throw invalid("That line belongs to another order.");
      const hold = await base.find(tx, "reservations", { order_line_id: line.id });
      const free = (hold?.quantity ?? 0) - (packed[line.id] ?? 0);
      if (l.quantity > free) throw conflict(`Only ${Math.max(0, free)} of ${line.title} are ready to pack.`);
      await base.insert(tx, "fulfillment_lines", {
        fulfillment_id: f.id,
        order_line_id: line.id,
        quantity: l.quantity,
      });
    }
    if (order.status === "packing") await base.setStatus(tx, "orders", orderId, "ready_to_ship", f.number);
    await audit(tx, actor, "parcel.packed", "order", orderId, {
      parcel: f.number,
      units: lines.reduce((n, l) => n + l.quantity, 0),
    });
    return f;
  });
}
export type ShipInput = { carrier: string; tracking_number: string; tracking_url: string; shipping_cost_minor: number };
/** Sends a parcel: takes the units off the shelf once, records their cost, and tells Shopify and the customer. */
export function ship(actor: Actor, fulfillmentId: string, input: ShipInput) {
  requireRole(actor, "fulfillment");
  return write(actor, async (tx) => {
    const f0 = await base.lock(tx, "fulfillments", fulfillmentId, "Parcel");
    const order = await base.lock(tx, "orders", f0.order_id);
    if (f0.status === "shipped") throw conflict("This parcel is already shipped.");
    const f = await base.setStatus(tx, "fulfillments", fulfillmentId, "shipped", input.tracking_number, {
      ...input,
      shipped_at: new Date(),
    });
    let cost = 0;
    const eventLines: object[] = [],
      payload: { externalLineId: string; quantity: number }[] = [];
    for (const fl of await base.list(tx, "fulfillment_lines", { fulfillment_id: fulfillmentId })) {
      const line = await base.lock(tx, "order_lines", fl.order_line_id);
      await stock.lockStock(tx, line.variant_id!, order.warehouse_id);
      const hold = (await base.find(tx, "reservations", { order_line_id: line.id }))!;
      await base.update(tx, "reservations", hold.id, {
        quantity: hold.quantity - fl.quantity,
        wanted: hold.wanted - fl.quantity,
      });
      const taken = await take(tx, actor, {
        variantId: line.variant_id!,
        warehouseId: order.warehouse_id,
        quantity: fl.quantity,
        type: "sale",
        key: `sale:${fl.id}`,
        referenceType: "fulfillment",
        referenceId: fulfillmentId,
      });
      for (const t of taken)
        await base.insert(tx, "fulfillment_lots", {
          fulfillment_line_id: fl.id,
          lot_id: t.lot_id,
          bin_id: t.bin_id,
          quantity: t.quantity,
          unit_cost_minor: t.unit_cost_minor,
        });
      const lineCost = Math.round(taken.reduce((n, t) => n + t.quantity * Number(t.unit_cost_minor), 0));
      cost += lineCost;
      await base.increment(tx, "order_lines", line.id, { fulfilled: fl.quantity });
      eventLines.push({ sku: line.sku, quantity: fl.quantity, cost_minor: lineCost });
      if (line.external_id) payload.push({ externalLineId: line.external_id, quantity: fl.quantity });
    }
    const lines = await base.list(tx, "order_lines", { order_id: order.id });
    const complete = lines.every((l) => l.fulfilled + l.cancelled === l.quantity);
    await base.update(tx, "orders", order.id, { fulfillment_status: complete ? "fulfilled" : "partial" });
    if (order.status === "ready_to_ship")
      await base.setStatus(
        tx,
        "orders",
        order.id,
        "shipped",
        complete ? "Everything shipped" : "Part of the order shipped",
      );
    await recordFinancial(tx, {
      type: "order.fulfilled",
      sourceType: "fulfillment",
      sourceId: f.id,
      key: f.id,
      currency: "USD",
      amount: cost,
      lines: eventLines,
      refs: {
        order: order.number,
        parcel: f.number,
        cost_basis: "landed cost, first in first out",
        shipping_cost_minor: input.shipping_cost_minor,
      },
    });
    const alankaraEmails = (await business(tx)).settings.customerEmails === "alankara";
    if (order.channel === "shopify")
      await queue(tx, "shopify", "fulfillment.create", `fulfillment:${f.id}`, {
        fulfillment_id: f.id,
        order_external_id: order.external_id,
        lines: payload,
        notify: !alankaraEmails,
      });
    if (alankaraEmails || order.channel !== "shopify") {
      const c = await base.find(tx, "customers", { id: order.customer_id });
      await email(
        tx,
        `shipped:${f.id}`,
        c?.email ?? "",
        `Your order ${order.external_name || order.number} has shipped`,
        [`It is on its way with ${input.carrier}. Tracking number: ${input.tracking_number}.`],
        input.tracking_url
          ? { label: "Follow the parcel", url: input.tracking_url }
          : order.channel === "practice" || order.channel === "shopify"
            ? await trackLink(tx, order.id)
            : undefined,
      );
    }
    await audit(tx, actor, "parcel.shipped", "order", order.id, {
      parcel: f.number,
      carrier: input.carrier,
      tracking_number: input.tracking_number,
    });
    return f;
  });
}
export function correctTracking(
  actor: Actor,
  id: string,
  input: Pick<ShipInput, "carrier" | "tracking_number" | "tracking_url">,
) {
  requireRole(actor, "fulfillment");
  return write(actor, async (tx) => {
    const f = await base.lock(tx, "fulfillments", id, "Parcel");
    if (f.status !== "shipped") throw conflict("Only a shipped parcel has tracking to correct.");
    const order = (await base.find(tx, "orders", { id: f.order_id }))!;
    if (order.channel === "shopify")
      await queue(tx, "shopify", "fulfillment.tracking", `tracking:${id}:${crypto.randomUUID()}`, {
        fulfillment_id: id,
      });
    await audit(tx, actor, "parcel.tracking_corrected", "order", f.order_id, {
      before: f.tracking_number,
      after: input.tracking_number,
    });
    return base.update(tx, "fulfillments", id, input);
  });
}
export function deliver(actor: Actor, id: string) {
  requireRole(actor, "fulfillment");
  return write(actor, async (tx) => {
    const f = await base.lock(tx, "fulfillments", id, "Parcel");
    const order = await base.lock(tx, "orders", f.order_id);
    const row = await base.setStatus(tx, "fulfillments", id, "delivered", "", { delivered_at: new Date() });
    const all = await base.list(tx, "fulfillments", { order_id: order.id });
    if (
      order.fulfillment_status === "fulfilled" &&
      order.status === "shipped" &&
      all.every((x) => ["delivered", "cancelled"].includes(x.status))
    )
      await base.setStatus(tx, "orders", order.id, "delivered");
    if (order.channel === "shopify")
      await queue(tx, "shopify", "fulfillment.delivered", `delivered:${id}`, { fulfillment_id: id });
    await audit(tx, actor, "parcel.delivered", "order", order.id, { parcel: f.number });
    return row;
  });
}

export function requestReturn(actor: Actor, orderId: string, input: ReturnInput) {
  requireRole(actor, "sales", "fulfillment");
  return write(actor, (tx) => openReturn(tx, actor, orderId, input));
}
export type ReturnInput = { reason: string; lines: { order_line_id: string; quantity: number }[] };
/** Opens a return, for staff or for the customer. Nothing is given back until staff approve and inspect it. */
export async function openReturn(tx: Tx, actor: Actor, orderId: string, input: ReturnInput) {
  await base.lock(tx, "orders", orderId);
  const lines = input.lines.filter((l) => l.quantity > 0);
  if (!lines.length) throw invalid("Choose what is coming back.");
  const ret = await base.insert(tx, "customer_returns", {
    number: await base.nextNumber(tx, "RET"),
    order_id: orderId,
    reason: input.reason,
    created_by: actor.userId,
  });
  for (const l of lines) {
    const line = await base.lock(tx, "order_lines", l.order_line_id);
    const open = await sales.openReturnUnits(tx, line.id);
    if (line.order_id !== orderId || l.quantity > line.fulfilled - open)
      throw conflict(`Only ${Math.max(0, line.fulfilled - open)} shipped units of ${line.title} can be returned.`);
    await base.insert(tx, "customer_return_lines", {
      return_id: ret.id,
      order_line_id: line.id,
      quantity: l.quantity,
    });
  }
  await base.update(tx, "orders", orderId, { return_status: "requested" });
  await audit(tx, actor, "return.requested", "order", orderId, { return: ret.number, reason: input.reason });
  return ret;
}
export function moveReturn(
  actor: Actor,
  id: string,
  status: "approved" | "rejected" | "received" | "cancelled" | "closed",
) {
  requireRole(actor, "sales", "fulfillment", "warehouse");
  return write(actor, async (tx) => {
    const r = await base.lock(tx, "customer_returns", id, "Return");
    const row = await base.setStatus(tx, "customer_returns", id, status);
    await base.update(tx, "orders", r.order_id, {
      return_status: ["rejected", "cancelled"].includes(status)
        ? "none"
        : status === "closed"
          ? "completed"
          : "in_progress",
    });
    await audit(tx, actor, `return.${status}`, "order", r.order_id, { return: r.number });
    return row;
  });
}
/** Good units go back on the shelf at the cost they left with. Damaged ones do not. */
export function inspectReturn(
  actor: Actor,
  id: string,
  input: { bin_id: string; lines: { line_id: string; restocked: number; damaged: number }[] },
) {
  requireRole(actor, "warehouse", "fulfillment");
  return write(actor, async (tx) => {
    const r = await base.lock(tx, "customer_returns", id, "Return");
    const order = await base.lock(tx, "orders", r.order_id);
    const bin = await base.find(tx, "bins", { id: input.bin_id });
    if (bin?.warehouse_id !== order.warehouse_id)
      throw invalid("Choose a bin in the warehouse this order shipped from.");
    await base.setStatus(tx, "customer_returns", id, "inspected");
    let restockValue = 0;
    for (const rl of await base.lockAll(tx, "customer_return_lines", { return_id: id })) {
      const counted = input.lines.find((l) => l.line_id === rl.id);
      if (!counted || counted.restocked + counted.damaged !== rl.quantity)
        throw invalid("Every returned unit must be counted as good or damaged.");
      const line = await base.lock(tx, "order_lines", rl.order_line_id);
      await base.update(tx, "customer_return_lines", rl.id, { restocked: counted.restocked, damaged: counted.damaged });
      await base.increment(tx, "order_lines", line.id, { returned: rl.quantity });
      let left = counted.restocked;
      if (left) await stock.lockStock(tx, line.variant_id!, order.warehouse_id);
      for (const lot of await sales.lotsSold(tx, line.id)) {
        if (!left) break;
        const quantity = Math.min(left, lot.free);
        if (!quantity) continue;
        await stock.move(tx, {
          idempotency_key: `return:${rl.id}:${lot.lot_id}`,
          variant_id: line.variant_id!,
          warehouse_id: order.warehouse_id,
          bin_id: input.bin_id,
          lot_id: lot.lot_id,
          quantity,
          type: "customer_return",
          unit_cost_minor: lot.unit_cost_minor,
          reference_type: "customer_return",
          reference_id: line.id,
          actor_id: actor.userId,
        });
        restockValue += quantity * Number(lot.unit_cost_minor);
        left -= quantity;
      }
      if (line.variant_id && counted.restocked) {
        await fillShortages(tx, line.variant_id, order.warehouse_id);
        await announce(tx, line.variant_id);
      }
    }
    if (restockValue)
      await recordFinancial(tx, {
        type: "inventory.adjusted",
        sourceType: "customer_return",
        sourceId: id,
        key: id,
        currency: "USD",
        amount: Math.round(restockValue),
        refs: { return: r.number, order: order.number, reason: "customer return restocked" },
      });
    await audit(tx, actor, "return.inspected", "order", order.id, { return: r.number, lines: input.lines });
    return { id, status: "inspected" };
  });
}
/** Sends the refund to Shopify, which owns the payment. It counts as completed only when Shopify confirms it. */
export function requestRefund(
  actor: Actor,
  orderId: string,
  input: { idempotency_key: string; amount_minor: number; reason: string; return_id: string | null },
) {
  requireRole(actor, "sales", "finance");
  return write(actor, async (tx) => {
    const order = await base.lock(tx, "orders", orderId);
    const before = await base.find(tx, "refunds", { id: input.idempotency_key });
    if (before) {
      if (before.order_id === orderId && before.amount_minor === input.amount_minor) return before;
      throw conflict(`Refund ${before.number} was already saved. Reload the page before you ask for another one.`);
    }
    if (order.channel !== "shopify" && order.channel !== "practice")
      throw conflict("This order was not paid on the website, so there is nothing to refund here.");
    const pending = (await base.list(tx, "refunds", { order_id: orderId, status: ["requested", "processing"] })).reduce(
      (n, r) => n + r.amount_minor,
      0,
    );
    if (input.amount_minor > order.paid_minor - order.refunded_minor - pending)
      throw conflict("That is more than what is left to refund on this order.");
    if (input.return_id) {
      const r = await base.find(tx, "customer_returns", { id: input.return_id });
      if (r?.order_id !== orderId || r.status !== "inspected")
        throw conflict("Inspect the return before you refund it.");
    }
    const refund = await base.insert(tx, "refunds", {
      id: input.idempotency_key,
      number: await base.nextNumber(tx, "RFD"),
      order_id: orderId,
      return_id: input.return_id,
      currency: order.currency,
      amount_minor: input.amount_minor,
      reason: input.reason,
      requested_by: actor.userId,
    });
    if (order.channel === "shopify")
      await queue(tx, "shopify", "refund.create", `refund:${refund.id}`, { refund_id: refund.id });
    await audit(tx, actor, "refund.requested", "order", orderId, {
      refund: refund.number,
      amount_minor: input.amount_minor,
      reason: input.reason,
    });
    if (order.channel === "practice") {
      await base.setStatus(tx, "refunds", refund.id, "processing");
      await practiceRefund(tx, order, { id: `practice:${refund.id}`, amount: refund.amount_minor }, false);
      return (await base.find(tx, "refunds", { id: refund.id }))!;
    }
    return refund;
  });
}
export async function completeRefund(
  tx: Tx,
  order: base.Row<"orders">,
  externalId: string,
  amount: number,
  who = "Shopify",
) {
  let refund = await base.find(tx, "refunds", { external_id: externalId });
  if (refund?.status === "completed") return;
  // Shopify's message can arrive before the answer to our own request: recognise our refund by order and amount.
  refund ??= await base.find(tx, "refunds", {
    order_id: order.id,
    status: "processing",
    amount_minor: amount,
    external_id: null,
  });
  if (!refund) {
    refund = await base.insert(tx, "refunds", {
      number: await base.nextNumber(tx, "RFD"),
      order_id: order.id,
      currency: order.currency,
      amount_minor: amount,
      reason: `Refunded in ${who}`,
      external_id: externalId,
    });
    await base.setStatus(tx, "refunds", refund.id, "processing");
  }
  await base.setStatus(tx, "refunds", refund.id, "completed", "", {
    external_id: externalId,
    completed_at: new Date(),
    error: "",
  });
  await base.increment(tx, "orders", order.id, { refunded_minor: amount });
  await recordFinancial(tx, {
    type: "customer.refund.completed",
    sourceType: "refund",
    sourceId: refund.id,
    key: externalId,
    currency: order.currency,
    amount,
    lines: [{ description: refund.reason, amount_minor: amount }],
    refs: { refund: refund.number, order: order.number, invoice: order.invoice_number, channel_refund: externalId },
  });
  if (refund.return_id) {
    const r = await base.lock(tx, "customer_returns", refund.return_id);
    if (r.status === "inspected") {
      await base.setStatus(tx, "customer_returns", r.id, "refunded");
      await base.update(tx, "orders", order.id, { return_status: "completed" });
    }
  }
  await audit(tx, SYSTEM, "refund.completed", "order", order.id, { refund: refund.number, amount_minor: amount });
}
/** Sends the same goods again at no charge, as its own order. */
export function replace(actor: Actor, returnId: string) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const r = await base.lock(tx, "customer_returns", returnId, "Return");
    const old = await base.lock(tx, "orders", r.order_id);
    await base.setStatus(tx, "customer_returns", returnId, "replaced");
    const order = await base.insert(tx, "orders", {
      number: await base.nextNumber(tx, "SO"),
      channel: "replacement",
      external_name: `Replaces ${old.external_name || old.number}`,
      replaces_order_id: old.id,
      customer_id: old.customer_id,
      warehouse_id: old.warehouse_id,
      currency: old.currency,
      payment_status: "paid",
      shipping_address: old.shipping_address,
    });
    const short: string[] = [];
    for (const rl of await base.list(tx, "customer_return_lines", { return_id: returnId })) {
      const from = (await base.find(tx, "order_lines", { id: rl.order_line_id }))!;
      const line = await base.insert(tx, "order_lines", {
        order_id: order.id,
        variant_id: from.variant_id,
        sku: from.sku,
        title: from.title,
        quantity: rl.quantity,
        unit_price_minor: 0,
      });
      const held = await reserve(tx, {
        orderLineId: line.id,
        variantId: from.variant_id!,
        warehouseId: old.warehouse_id,
        wanted: rl.quantity,
      });
      if (held < rl.quantity) short.push(`Short of stock: ${rl.quantity - held} of ${from.sku}`);
      await announce(tx, from.variant_id!);
    }
    await base.setStatus(tx, "orders", order.id, "payment_confirmed", "Replacement, nothing to pay", {
      exception: short.join(". "),
    });
    await base.update(tx, "orders", old.id, { return_status: "completed" });
    await audit(tx, actor, "return.replaced", "order", old.id, { return: r.number, new_order: order.number });
    return order;
  });
}
