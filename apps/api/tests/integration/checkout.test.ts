import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as practice from "@/integrations/checkout/practice";
import { sweep } from "@/repositories/sales";
import { write } from "@/repositories/db";
import { SYSTEM } from "@alankara/shared/types/actor";
import { world, type World } from "../support/setup";
import { shopTools } from "../support/shop";
import { SHOP } from "../support/providers";

// Next runs this after the answer was sent. There is no such moment in a test.
vi.mock("next/server", () => ({ after: () => undefined }));

let w: World;
const { call, boss, ready, publish } = shopTools(() => w);
beforeAll(async () => {
  w = await world("alankara_checkout");
  await w.sql`update businesses set is_demo = true`;
  const { env } = await import("@/config/env");
  Object.assign(env(), { SHOPIFY_SHOP: undefined });
});
afterAll(() => w?.stop());

const address = { name: "Asha Rao", line1: "12 Palm Ln", city: "Phoenix", state: "AZ", postal_code: "85001" };
const guest = (method: string, path: string, body?: object) => call(null, method, `/site${path}`, body);
const sold = async (name: string) => {
  const p = await ready(name);
  await publish(p.id);
  return p;
};
const open = (variant_id: string, quantity: number, price_minor = 7999, key: string = crypto.randomUUID()) =>
  guest("POST", "/checkouts", { key, lines: [{ variant_id, quantity, price_minor }] });
const pay = (id: string, email = "asha@example.com", result = "paid") =>
  guest("POST", `/checkouts/${id}/practice-payment`, { email, address, result });
async function buy(variant: string, quantity: number, email?: string) {
  const c = await open(variant, quantity);
  expect((await pay(c.data.id, email)).data.status).toBe("paid");
  const [order] = await w.sql`select * from orders where external_id = ${c.data.id}`;
  const { data } = await guest("POST", `/checkouts/${c.data.id}/order-link`);
  return { checkout: c.data.id as string, order: order!, token: data.token as string };
}
const stockOf = async (variant: string) =>
  (await w.sql`select on_hand, reserved from variant_stock where variant_id = ${variant}`)[0];
/** From paid to delivered, with the same steps the order page offers. */
async function deliver(id: string) {
  for (const status of ["picking", "packing"]) await boss("POST", `/orders/${id}/status`, { status });
  const d = await boss("GET", `/orders/${id}`);
  const parcel = await boss("POST", `/orders/${id}/parcels`, {
    lines: d.lines.map((l: { id: string; quantity: number }) => ({ order_line_id: l.id, quantity: l.quantity })),
  });
  await boss("POST", `/parcels/${parcel.id}/ship`, {
    carrier: "USPS",
    tracking_number: "9400",
    tracking_url: "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400",
  });
  await boss("POST", `/parcels/${parcel.id}/deliver`);
}

it("the cart takes prices and stock from the server, and says what left the website", async () => {
  const p = await sold("Cart saree"),
    q = await sold("Gone saree");
  await boss("POST", `/products/${q.id}/unpublish`, { note: "" });
  const { data } = await guest("POST", "/cart", {
    lines: [
      { variant_id: p.green, quantity: 11 },
      { variant_id: q.green, quantity: 1 },
    ],
  });
  expect(data).toMatchObject({ ready: false, gone: [q.green], checkout: "practice" });
  expect(data.lines[0]).toMatchObject({
    price_minor: 7999,
    most: 10,
    buy: "ok",
    options: expect.stringContaining("Green"),
  });
  expect(JSON.stringify(data)).not.toMatch(/cost|supplier|margin/);
  const many = await open(p.green, 11);
  expect([many.status, many.error.message]).toEqual([409, "Only 10 of Cart saree left. You asked for 11."]);
  const old = await open(p.green, 1, 5000);
  expect([old.status, old.error.message]).toEqual([409, "The price of Cart saree is now $79.99."]);
  expect((await w.sql`select 1 from checkouts`).length).toBe(0);
});
it("ten in stock, two sold, eight left, and the shelf goes down once", async () => {
  const p = await sold("Ten saree"),
    key = crypto.randomUUID();
  const [a, b] = await Promise.all([open(p.green, 2, 7999, key), open(p.green, 2, 7999, key)]);
  expect(a.data.id).toBe(b.data.id);
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 10, reserved: 0 });
  const paid = await Promise.all([pay(a.data.id), pay(a.data.id)]);
  expect(paid.map((r) => r.data.status)).toEqual(["paid", "paid"]);
  const orders = await w.sql`select * from orders where external_id = ${a.data.id}`;
  expect(orders).toHaveLength(1);
  const order = orders[0]!;
  expect(order).toMatchObject({
    channel: "practice",
    status: "payment_confirmed",
    payment_status: "paid",
    subtotal_minor: 15998,
    shipping_minor: 599,
    total_minor: 16597,
    paid_minor: 16597,
  });
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 10, reserved: 2 });
  expect((await guest("POST", "/cart", { lines: [{ variant_id: p.green, quantity: 1 }] })).data.lines[0].most).toBe(8);
  const list = await boss("GET", `/orders?q=${order.number}`);
  expect(list.rows).toHaveLength(1);
  expect((await guest("GET", `/checkouts/${a.data.id}`)).data).toMatchObject({
    status: "paid",
    order: { number: order.number },
  });
  await deliver(order.id);
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 8, reserved: 0 });
  const moves =
    await w.sql`select sum(quantity)::int as n from inventory_movements where variant_id = ${p.green} and type = 'sale'`;
  expect(moves[0]!.n).toBe(-2);
  const events = await w.sql`select type from financial_events where source_id = ${order.id} order by type`;
  expect(events.map((e) => e.type)).toEqual(["customer.payment.received", "sales.invoice.created"]);
  expect((await boss("GET", `/orders/${order.id}`)).payments).toMatchObject([{ kind: "sale", status: "success" }]);
});
it("two people want the last piece: one gets it, the other is told before paying", async () => {
  const p = await sold("Last saree");
  await w.sql`update variants set safety_stock = 9 where id = ${p.green}`;
  const both = await Promise.all([open(p.green, 1), open(p.green, 1)]);
  const paid = await Promise.all(both.map((c, i) => pay(c.data.id, `buyer${i}@example.com`)));
  expect(paid.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(paid.find((r) => r.status === 409)!.error.message).toBe("Last saree is sold out. Nothing was charged.");
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 10, reserved: 1 });
});
it("an order refunded in full before it ships can still be cancelled, and nothing is refunded twice", async () => {
  const p = await sold("Refunded saree"),
    { order } = await buy(p.green, 1);
  await boss("POST", `/orders/${order.id}/refunds`, {
    amount_minor: order.paid_minor,
    reason: "Asked for it",
    idempotency_key: crypto.randomUUID(),
  });
  await boss("POST", `/orders/${order.id}/cancel`, { note: "Not sent" });
  const [now] = await w.sql`select status, refunded_minor from orders where id = ${order.id}`;
  expect(now).toMatchObject({ status: "cancelled", refunded_minor: order.paid_minor });
  expect(await w.sql`select 1 from refunds where order_id = ${order.id}`).toHaveLength(1);
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 10, reserved: 0 });
});
it("a made-up visitor name does not lift the limit of the address it comes from", async () => {
  const { limitVisitor } = await import("@/services/checkout"),
    from = "203.0.113.9";
  for (let i = 0; i < 50; i++) await limitVisitor("trial", { name: `made up ${i}`, from }, 2);
  await expect(limitVisitor("trial", { name: "one more", from }, 2)).rejects.toThrow("too many");
  await expect(limitVisitor("trial", { name: "one more", from: "203.0.113.10" }, 2)).resolves.toBeUndefined();
});
it("a declined payment makes no order, and the same checkout can be paid after it", async () => {
  const p = await sold("Declined saree"),
    c = await open(p.green, 1);
  const no = await pay(c.data.id, "asha@example.com", "declined");
  expect(no.data).toMatchObject({ status: "failed", message: expect.stringContaining("No money was taken") });
  expect(await w.sql`select 1 from orders where external_id = ${c.data.id}`).toHaveLength(0);
  expect((await pay(c.data.id)).data.status).toBe("paid");
});
it("nothing can be paid after its product left the website or the checkout closed", async () => {
  const p = await sold("Pulled saree"),
    [a, b] = [await open(p.green, 1), await open(p.pink, 1, 8499)];
  await w.sql`update checkouts set expires_at = now() - interval '1 minute' where id = ${b.data.id}`;
  expect((await pay(b.data.id)).error.message).toContain("has closed");
  await write(SYSTEM, sweep);
  expect((await guest("GET", `/checkouts/${b.data.id}`)).data.status).toBe("expired");
  await boss("POST", `/products/${p.id}/unpublish`, { note: "" });
  expect((await pay(a.data.id)).status).toBe(409);
});
it("a practice message counts once, only with its signature, and only in a practice database", async () => {
  const p = await sold("Message saree"),
    c = await open(p.green, 1);
  const { raw, signature } = practice.message(
    `${c.data.id}:paid`,
    practice.paidOrder({
      checkoutId: c.data.id,
      currency: "USD",
      customer: { email: "m@example.com", name: "M", phone: "" },
      address,
      lines: [
        {
          sku: (await w.sql`select sku from variants where id = ${p.green}`)[0]!.sku,
          title: "x",
          quantity: 1,
          unitPrice: 7999,
        },
      ],
    }),
  );
  const { handle } = await import("@/middleware/handler");
  const send = async (body: string, sign: string) =>
    (
      await handle(
        new Request("http://x/api/v1/webhooks/practice", {
          method: "POST",
          headers: { "x-practice-signature": sign },
          body,
        }),
        ["webhooks", "practice"],
      )
    ).status;
  expect(await send(raw.replace("7999", "1"), signature)).toBe(401);
  expect(await send(raw, "")).toBe(401);
  await w.sql`update businesses set is_demo = false`;
  expect(await send(raw, signature)).toBe(404);
  expect((await pay(c.data.id)).status).toBe(404);
  expect((await open(p.green, 1)).error.code).toBe("no_checkout");
  await w.sql`update businesses set is_demo = true`;
  expect([await send(raw, signature), await send(raw, signature)]).toEqual([201, 201]);
  expect(await w.sql`select 1 from orders where external_id = ${c.data.id}`).toHaveLength(1);
  expect(await stockOf(p.green)).toMatchObject({ reserved: 1 });
});
it("a guest opens an order only by its private link", async () => {
  const p = await sold("Link saree"),
    { order, token } = await buy(p.green, 1, "Link@Example.com");
  const seen = await guest("GET", `/orders/${token}`);
  expect(seen.data).toMatchObject({
    number: order.number,
    status: "payment_confirmed",
    can_cancel: true,
    can_return: false,
  });
  expect(JSON.stringify(seen.data)).not.toMatch(/cost|supplier|margin|profit|exception|example\.com/i);
  expect((await guest("GET", `/orders/${order.id}`)).status).toBe(404);
  expect((await guest("GET", `/orders/${order.number}`)).status).toBe(404);
  const right = await guest("POST", "/orders/find", { number: order.number, email: "link@example.com" }),
    wrong = await guest("POST", "/orders/find", { number: order.number, email: "other@example.com" });
  expect(right).toEqual(wrong);
  const mails = await w.sql`select payload from outbox where idempotency_key like ${`order-link:${order.id}%`}`;
  expect(mails.map((m) => m.payload.to)).toEqual(["link@example.com"]);
  const mailed = new URL(mails[0]!.payload.link.url).pathname.split("/").pop()!;
  expect((await guest("GET", `/orders/${mailed}`)).data.number).toBe(order.number);
  await w.sql`update order_links set expires_at = now() where token_hash = ${createHash("sha256").update(mailed).digest("hex")}`;
  expect((await guest("GET", `/orders/${mailed}`)).error.code).toBe("link_over");
  for (let i = 0; i < 4; i++) await guest("POST", "/orders/find", { number: "SO-1", email: "link@example.com" });
  expect((await guest("POST", "/orders/find", { number: "SO-1", email: "link@example.com" })).status).toBe(429);
});
it("a guest asks to cancel, and you decide", async () => {
  const p = await sold("Cancel saree"),
    a = await buy(p.green, 2),
    b = await buy(p.green, 1);
  for (const x of [a, b]) await guest("POST", `/orders/${x.token}/cancel`, { reason: "Ordered twice" });
  expect((await boss("GET", `/orders/${a.order.id}`)).cancel_reason).toBe("Ordered twice");
  await boss("POST", `/orders/${b.order.id}/keep`, { note: "" });
  expect((await guest("GET", `/orders/${b.token}`)).data).toMatchObject({
    cancel_requested_at: null,
    status: "payment_confirmed",
  });
  await boss("POST", `/orders/${a.order.id}/cancel`, { note: "" });
  expect((await guest("GET", `/orders/${a.token}`)).data).toMatchObject({
    status: "cancelled",
    payment_status: "refunded",
    refunded_minor: 2 * 7999 + 599,
  });
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 10, reserved: 1 });
});
it("a guest returns part of a delivered order, you inspect it, and the money goes back once", async () => {
  const p = await sold("Return saree"),
    { order, token } = await buy(p.green, 2);
  await deliver(order.id);
  expect((await guest("GET", `/orders/${token}`)).data.can_return).toBe(false);
  await boss("PUT", "/settings/rules", { settings: { returnDays: 14 } });
  const seen = (await guest("GET", `/orders/${token}`)).data;
  expect(seen).toMatchObject({
    can_return: true,
    can_cancel: false,
    parcels: [{ status: "delivered", carrier: "USPS" }],
  });
  const ask = (quantity: number) =>
    guest("POST", `/orders/${token}/returns`, {
      reason: seen.reasons[0],
      lines: [{ order_line_id: seen.lines[0].id, quantity }],
    });
  expect((await ask(3)).status).toBe(409);
  expect((await ask(1)).status).toBe(201);
  expect((await guest("GET", `/orders/${token}`)).data.lines[0].returnable).toBe(1);
  const [ret] = (await boss("GET", `/orders/${order.id}`)).returns;
  for (const status of ["approved", "received"]) await boss("POST", `/returns/${ret.id}/status`, { status });
  await boss("POST", `/returns/${ret.id}/inspection`, {
    bin_id: w.bin,
    lines: [{ line_id: ret.lines[0].id, restocked: 1, damaged: 0 }],
  });
  expect(await stockOf(p.green)).toMatchObject({ on_hand: 9 });
  const refund = { idempotency_key: crypto.randomUUID(), amount_minor: 7999, reason: "Returned", return_id: ret.id };
  await boss("POST", `/orders/${order.id}/refunds`, refund);
  await boss("POST", `/orders/${order.id}/refunds`, refund);
  const d = await boss("GET", `/orders/${order.id}`);
  expect(d).toMatchObject({ refunded_minor: 7999, payment_status: "partially_refunded", return_status: "completed" });
  expect(d.refunds).toMatchObject([{ status: "completed", amount_minor: 7999 }]);
});
it("with Shopify connected the customer pays there, at our price, and the order finds its checkout", async () => {
  const { env } = await import("@/config/env"),
    { deliver: send, importOrder } = await import("@/services/shopify");
  Object.assign(env(), { SHOPIFY_SHOP: SHOP });
  await boss("POST", "/integrations/shopify/locations", {
    warehouse_id: w.warehouse.id,
    location_id: "gid://shopify/Location/1",
  });
  const p = await ready("Shopify saree");
  await publish(p.id);
  expect((await open(p.green, 1)).error.message).toContain("cannot be bought right now");
  const drain = async () => {
    const { handleWebhooks: _, ...jobs } = await import("@/services/jobs");
    void _;
    await jobs.sendToShopify();
  };
  await drain();
  void send;
  expect(w.providers.writes.filter((x) => x.name === "Publish").at(-1)!.variables.input).toEqual([
    { publicationId: "gid://shopify/Publication/2" },
  ]);
  const shopifyProduct = [...w.providers.products.values()].at(-1)!;
  shopifyProduct.variants.forEach((v: { price: string }) => (v.price = "60.00"));
  const c = await open(p.green, 2);
  expect(c.data).toMatchObject({ status: "open", url: expect.stringContaining(`https://${SHOP}/cart/`) });
  expect(w.providers.carts).toHaveLength(2);
  expect((await guest("GET", `/checkouts/${c.data.id}`)).data.order).toBeNull();
  const [m] =
    await w.sql`select external_id from integration_mappings where entity = 'variant' and internal_id = ${p.green}`;
  const sku = (await w.sql`select sku from variants where id = ${p.green}`)[0]!.sku;
  const o = w.providers.placeOrder({ variantId: m!.external_id, sku, quantity: 2, unit: 7999, checkout: c.data.id });
  await importOrder(o.id);
  await importOrder(o.id);
  expect((await guest("GET", `/checkouts/${c.data.id}`)).data).toMatchObject({
    status: "paid",
    order: { number: o.name },
  });
  const [row] = await w.sql`select id, shipping_method from orders where external_id = ${o.id}`;
  expect(row!.shipping_method).toBe("Standard");
  expect(await w.sql`select method, status from order_payments where order_id = ${row!.id}`).toMatchObject([
    { method: "Visa", status: "success" },
  ]);
  Object.assign(env(), { SHOPIFY_SHOP: undefined });
});
it("an archived product keeps its orders and leaves the website", async () => {
  const p = await sold("Archived saree"),
    { order, checkout } = await buy(p.green, 1),
    slug = (await w.sql`select slug from products where id = ${p.id}`)[0]!.slug;
  expect((await guest("GET", `/products/${slug}`)).status).toBe(200);
  await deliver(order.id);
  await boss("POST", `/products/${p.id}/archive`, { note: "Not made any more" });
  expect((await guest("GET", `/products/${slug}`)).status).toBe(404);
  expect((await guest("GET", "/catalog?q=Archived")).data.total).toBe(0);
  expect((await open(p.green, 1)).status).toBe(409);
  const d = await boss("GET", `/orders/${order.id}`);
  expect(d.lines[0]).toMatchObject({ quantity: 1, title: expect.stringContaining("Archived saree") });
  expect((await guest("GET", `/checkouts/${checkout}`)).data.status).toBe("paid");
});
