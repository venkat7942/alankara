import { createHash, randomBytes } from "node:crypto";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { env } from "@/config/env";
import * as base from "@/repositories/base";
import { read, write, type Tx } from "@/repositories/db";
import * as sales from "@/repositories/sales";
import * as views from "@/repositories/views";
import { AppError, conflict, notFound } from "@/utilities/errors";
import { limit, limitVisitor, type Visitor } from "./checkout";
import { audit, business, email, requireRole } from "./common";
import { openReturn, type ReturnInput } from "./orders";

/** What a customer without an account may do with an order: open it by a private link, ask to cancel, ask to return. */
const DAYS = 60;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const GUEST: Actor = { ...SYSTEM, label: "Customer" };

async function newLink(tx: Tx, orderId: string) {
  const token = randomBytes(24).toString("base64url");
  await base.insert(tx, "order_links", {
    order_id: orderId,
    token_hash: hash(token),
    expires_at: new Date(Date.now() + DAYS * 86_400_000),
  });
  return token;
}
export const trackLink = async (tx: Tx, orderId: string) => ({
  label: "See your order",
  url: `${env().APP_URL}/track/${await newLink(tx, orderId)}`,
});
/** For staff, when a customer calls. */
export function linkFor(actor: Actor, orderId: string) {
  requireRole(actor, "sales", "fulfillment");
  return write(actor, async (tx) => {
    await base.lock(tx, "orders", orderId);
    await audit(tx, actor, "order.link_made", "order", orderId);
    return { url: (await trackLink(tx, orderId)).url };
  });
}
/** For the browser that just paid. The checkout number is known to that browser alone, and only for a day. */
export const linkOfCheckout = (id: string) =>
  write(SYSTEM, async (tx) => {
    const c = await base.find(tx, "checkouts", { id });
    if (!c?.order_id || c.created_at.getTime() < Date.now() - 86_400_000) throw notFound("That order");
    return { token: await newLink(tx, c.order_id) };
  });
/** Never says whether the order exists. A link goes to the email address that is on the order, to nobody else. */
export async function find(input: { number: string; email: string }, visitor: Visitor) {
  await limitVisitor("find", visitor, 20);
  await limit("find-email", input.email.toLowerCase(), 5);
  await write(SYSTEM, async (tx) => {
    const o = await sales.orderOf(tx, input.number, input.email);
    if (!o) return;
    await email(
      tx,
      `order-link:${o.id}:${crypto.randomUUID()}`,
      o.email,
      `Your order ${o.external_name || o.number}`,
      ["Here is a private link to your order. Do not share it: whoever has it can see the order."],
      await trackLink(tx, o.id),
    );
  });
  return { sent: true };
}

async function opened(tx: Tx, token: string) {
  const link = await base.find(tx, "order_links", { token_hash: hash(token) });
  if (!link || link.expires_at < new Date())
    throw new AppError(404, "link_over", "This link no longer works. Ask for a new one with your order number.");
  return (await base.find(tx, "orders", { id: link.order_id }))!;
}
const NOT_SENT = ["received", "payment_pending", "payment_confirmed", "picking", "packing", "ready_to_ship"];
async function rights(tx: Tx, o: base.Row<"orders">) {
  const days = (await business(tx)).settings.returnDays,
    parcels = await views.parcels(tx, o.id),
    last = parcels.map((p) => p.delivered_at?.getTime() ?? 0).reduce((a, b) => Math.max(a, b), 0),
    until = days && last ? new Date(last + days * 86_400_000) : null;
  return {
    parcels,
    can_cancel: NOT_SENT.includes(o.status) && o.fulfillment_status === "unfulfilled" && !o.cancel_requested_at,
    return_until: until,
    can_return: Boolean(until && until > new Date() && ["delivered", "closed"].includes(o.status)),
  };
}
export const order = (token: string) =>
  read(SYSTEM, async (tx) => {
    const o = await opened(tx, token),
      r = await rights(tx, o),
      lines = await views.orderLines(tx, o.id),
      returns = await views.returns(tx, o.id);
    const open = new Map<string, number>();
    for (const l of lines) open.set(l.id, await sales.openReturnUnits(tx, l.id));
    return {
      number: o.external_name || o.number,
      status: o.status,
      payment_status: o.payment_status,
      placed_at: o.placed_at,
      currency: o.currency,
      subtotal_minor: o.subtotal_minor,
      discount_minor: o.discount_minor,
      shipping_minor: o.shipping_minor,
      tax_minor: o.tax_minor,
      total_minor: o.total_minor,
      refunded_minor: o.refunded_minor,
      shipping_method: o.shipping_method,
      address: o.shipping_address,
      lines: lines.map((l) => ({
        id: l.id,
        title: l.title,
        quantity: l.quantity,
        cancelled: l.cancelled,
        shipped: l.fulfilled,
        returnable: r.can_return ? Math.max(0, l.fulfilled - open.get(l.id)!) : 0,
        unit_price_minor: l.unit_price_minor,
      })),
      parcels: r.parcels
        .filter((p) => ["shipped", "delivered"].includes(p.status))
        .map((p) => ({
          number: p.number,
          status: p.status,
          carrier: p.carrier,
          tracking_number: p.tracking_number,
          tracking_url: p.tracking_url,
          shipped_at: p.shipped_at,
          delivered_at: p.delivered_at,
        })),
      returns: returns.map((x) => ({ number: x.number, status: x.status, reason: x.reason, created_at: x.created_at })),
      reasons: (await base.list(tx, "choice_lists", { list: "return_reason", active: true }, "sort")).map(
        (c) => c.label,
      ),
      cancel_requested_at: o.cancel_requested_at,
      can_cancel: r.can_cancel,
      can_return: r.can_return,
      return_until: r.return_until,
    };
  });
/** Only asks. You decide, and the money goes back only when the payment company confirms it. */
export const askCancel = (token: string, reason: string) =>
  write(SYSTEM, async (tx) => {
    const o = await base.lock(tx, "orders", (await opened(tx, token)).id);
    if (o.cancel_requested_at) return { asked: true };
    if (!(await rights(tx, o)).can_cancel)
      throw conflict("Your order is already on its way, so it can no longer be cancelled. You can return it instead.");
    await base.update(tx, "orders", o.id, { cancel_requested_at: new Date(), cancel_reason: reason });
    await audit(tx, GUEST, "order.cancel_asked", "order", o.id, { reason });
    return { asked: true };
  });
export const askReturn = (token: string, input: ReturnInput) =>
  write(SYSTEM, async (tx) => {
    const o = await opened(tx, token);
    if (!(await rights(tx, o)).can_return)
      throw conflict("This order can no longer be returned here. Write to us instead.");
    const r = await openReturn(tx, GUEST, o.id, input);
    return { number: r.number };
  });
