import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as base from "@/repositories/base";
import { read, write } from "@/repositories/db";
import * as reports from "@/repositories/reports";
import * as bills from "@/services/bills";
import * as costing from "@/services/costing";
import * as inventory from "@/services/inventory";
import * as jobs from "@/services/jobs";
import { buyLabel } from "@/services/labels";
import * as orders from "@/services/orders";
import * as po from "@/services/purchase-orders";
import { receive } from "@/services/receiving";
import * as shipments from "@/services/shipments";
import * as shopify from "@/services/shopify";
import { reserve } from "@/services/stock";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import * as pv from "@/validators/purchasing";
import * as av from "@/validators/admin";
import { LOCATION } from "../support/providers";
import { world, type World } from "../support/setup";

let w: World, s: Actor;
type Variant = { id: string; product_id: string; sku: string };
beforeAll(async () => {
  w = await world("alankara_operations");
  s = await w.supplier("ops@supplier.test");
  await shopify.mapLocation(w.boss, { warehouse_id: w.warehouse.id, location_id: LOCATION });
});
afterAll(() => w?.stop());
const stock = async (v: Variant) =>
  (
    await w.sql`select on_hand, reserved, available from variant_stock where variant_id = ${v.id} and warehouse_id = ${w.warehouse.id}`
  )[0];
const add = (v: Variant, quantity: number, cost = 500) =>
  inventory.adjust(
    w.boss,
    av.adjustment.parse({
      idempotency_key: crypto.randomUUID(),
      variant_id: v.id,
      bin_id: w.bin,
      quantity,
      reason: "count",
      unit_cost_minor: cost,
    }),
  );
let n = 0;
/** A product with stock that is live in Shopify. */
async function live(quantity: number) {
  const v = await w.product(s, `OPS-${++n}`);
  await add(v, quantity);
  await costing.setPrice(w.boss, v.id, { price_minor: 2000, reason: "" });
  await w.sql`update products set compliance_status = 'cleared', status = 'active' where id = ${v.product_id}`;
  await shopify.requestPublish(w.boss, v.product_id);
  await jobs.sendToShopify();
  const [m] =
      await w.sql`select external_id from integration_mappings where entity = 'variant' and internal_id = ${v.id}`,
    [i] =
      await w.sql`select external_id from integration_mappings where entity = 'inventory_item' and internal_id = ${v.id}`;
  return { v, shopVariant: m!.external_id as string, free: () => w.providers.available.get(i!.external_id as string) };
}
const buy = async (l: Awaited<ReturnType<typeof live>>, quantity: number, more: object = {}) => {
  const o = w.providers.placeOrder({ variantId: l.shopVariant, sku: l.v.sku, quantity, unit: 2000, ...more });
  const r = await shopify.importOrder(o.id);
  return { o, id: r.id };
};
const row = async (id: string) => (await w.sql`select * from orders where id = ${id}`)[0]!;
async function shipAll(id: string, quantity: number) {
  await orders.step(w.boss, id, "picking", "");
  await orders.step(w.boss, id, "packing", "");
  return shipPart(id, quantity);
}
async function shipPart(id: string, quantity: number) {
  const [l] = await w.sql`select id from order_lines where order_id = ${id}`;
  const f = await orders.pack(w.boss, id, { lines: [{ order_line_id: l!.id, quantity }] });
  await orders.ship(w.boss, f.id, {
    carrier: "UPS",
    tracking_number: `1Z${f.number}`,
    tracking_url: "",
    shipping_cost_minor: 400,
  });
  return f;
}

describe("stock", () => {
  it("30 simultaneous reservations for 10 units: exactly 10 win", async () => {
    const v = await w.product(s, "RACE");
    await add(v, 10);
    const line = await write(SYSTEM, async (tx) => {
      const o = await base.insert(tx, "orders", {
        number: "TEST-RACE",
        channel: "direct",
        warehouse_id: w.warehouse.id,
        currency: "USD",
      });
      return Promise.all(
        Array.from({ length: 30 }, () =>
          base.insert(tx, "order_lines", {
            order_id: o.id,
            variant_id: v.id,
            title: "x",
            quantity: 1,
            unit_price_minor: 1,
          }),
        ),
      );
    });
    const results = await Promise.allSettled(
      line.map((l) =>
        write(SYSTEM, (tx) =>
          reserve(tx, {
            orderLineId: l.id,
            variantId: v.id,
            warehouseId: w.warehouse.id,
            wanted: 1,
            allOrNothing: true,
          }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(10);
    expect(await stock(v)).toEqual({ on_hand: 10, reserved: 10, available: 0 });
    await expect(
      inventory.adjust(w.boss, {
        idempotency_key: "take-reserved",
        variant_id: v.id,
        bin_id: w.bin,
        quantity: -1,
        reason: "x",
        write_off: true,
        unit_cost_minor: null,
      }),
    ).rejects.toMatchObject({ constraint_name: "no_overselling" });
  });
  it("an unpaid hold expires and gives its units back once", async () => {
    const v = await w.product(s, "HOLD");
    await add(v, 5);
    await write(SYSTEM, async (tx) => {
      const o = await base.insert(tx, "orders", {
        number: "TEST-HOLD",
        channel: "direct",
        warehouse_id: w.warehouse.id,
        currency: "USD",
      });
      const l = await base.insert(tx, "order_lines", {
        order_id: o.id,
        variant_id: v.id,
        title: "x",
        quantity: 3,
        unit_price_minor: 1,
      });
      await reserve(tx, {
        orderLineId: l.id,
        variantId: v.id,
        warehouseId: w.warehouse.id,
        wanted: 3,
        expiresAt: new Date(Date.now() - 1000),
      });
    });
    expect((await stock(v))!.available).toBe(2);
    expect(
      await Promise.all([orders.expireHolds(), orders.expireHolds()]).then((x) => x.filter(Boolean).length),
    ).toBeGreaterThanOrEqual(1);
    expect(await stock(v)).toEqual({ on_hand: 5, reserved: 0, available: 5 });
    expect(await orders.expireHolds()).toBe(0);
  });
  it("adjustments and transfers with the same key happen once; write-offs reach the register", async () => {
    const v = await w.product(s, "MOVE");
    await add(v, 10, 700);
    const other = await w.sql`insert into bins (warehouse_id, code) values (${w.warehouse.id}, 'B2') returning id`;
    const off = {
      idempotency_key: "write-off-1",
      variant_id: v.id,
      bin_id: w.bin,
      quantity: -2,
      reason: "broken",
      write_off: true,
      unit_cost_minor: null,
    };
    await Promise.all([inventory.adjust(w.boss, off), inventory.adjust(w.boss, off)]);
    expect((await stock(v))!.on_hand).toBe(8);
    expect(
      (await w.sql`select amount_minor from financial_events where type = 'inventory.written_off'`).map(
        (e) => e.amount_minor,
      ),
    ).toEqual([-1400]);
    const move = {
      idempotency_key: "transfer-1",
      variant_id: v.id,
      from_bin_id: w.bin,
      to_bin_id: other[0]!.id,
      quantity: 8,
    };
    await inventory.transfer(w.boss, move);
    expect(await inventory.transfer(w.boss, move)).toEqual({ repeated: true });
    expect((await stock(v))!.on_hand).toBe(8);
    await expect(inventory.transfer(w.boss, { ...move, idempotency_key: "transfer-2" })).rejects.toThrow(
      "Only 0 units",
    );
  });
  it("the balance always equals the ledger", async () => {
    expect(
      await w.sql`select s.variant_id from variant_stock s where on_hand <> (select coalesce(sum(quantity), 0) from inventory_movements m where m.variant_id = s.variant_id and m.warehouse_id = s.warehouse_id) or reserved <> (select coalesce(sum(quantity), 0) from reservations r where r.variant_id = s.variant_id and r.warehouse_id = s.warehouse_id)`,
    ).toHaveLength(0);
  });
});

describe("purchasing", () => {
  it("handles two shipments, partial receipts, damage and a returned lot", async () => {
    const v = await w.product(s, "PART");
    const { po: p, shipment: one } = await w.delivered(
      s,
      [{ variant_id: v.id, quantity: 100, unit_cost_minor: 10000 }],
      60,
    );
    const [l1] = await w.lineOf(one.id);
    const count = (key: string, x: object) =>
      pv.receipt.parse({ idempotency_key: key, lines: [{ shipment_line_id: l1, bin_id: w.bin, accepted: 0, ...x }] });
    await receive(w.boss, one.id, count("partial-1", { accepted: 30 }));
    expect((await w.sql`select status from shipments where id = ${one.id}`)[0]!.status).toBe("delivered");
    await expect(receive(w.boss, one.id, count("partial-2", { accepted: 31 }))).rejects.toThrow("Only 30 units");
    await receive(w.boss, one.id, count("partial-3", { accepted: 25, damaged: 2, rejected: 1, missing: 2 }));
    expect((await w.sql`select status from purchase_orders where id = ${p.id}`)[0]!.status).toBe("partially_received");
    const two = await w.sendShipment(s, p.id);
    const [l2] = await w.lineOf(two.id);
    await receive(
      w.boss,
      two.id,
      pv.receipt.parse({
        idempotency_key: "partial-4",
        lines: [{ shipment_line_id: l2, bin_id: w.bin, accepted: 40 }],
      }),
    );
    expect((await w.sql`select status from purchase_orders where id = ${p.id}`)[0]!.status).toBe("received");
    expect(
      (
        await w.sql`select accepted, damaged, rejected, missing, received from po_lines where purchase_order_id = ${p.id}`
      )[0],
    ).toEqual({ accepted: 95, damaged: 2, rejected: 1, missing: 2, received: 98 });
    expect((await stock(v))!.on_hand).toBe(95);
    const [pl] = await w.sql`select id from po_lines where purchase_order_id = ${p.id}`;
    const back = (quantity: number) =>
      bills.createReturn(w.boss, {
        purchase_order_id: p.id,
        reason: "cracked",
        lines: [{ po_line_id: pl!.id, quantity }],
      });
    await expect(back(4)).rejects.toThrow("Only 3");
    await back(3);
    await expect(back(1)).rejects.toThrow("Only 0");
    await costing.runLandedCost(w.boss, one.id, { finalize: false, absorb_losses: true });
    expect((await w.sql`select sum(quantity)::int as n from landed_cost_lines`)[0]!.n).toBeGreaterThanOrEqual(55);
  });
  it("joins two orders in one shipment", async () => {
    const [x, y] = [await w.product(s, "JOIN-1"), await w.product(s, "JOIN-2")];
    const ids: string[] = [];
    for (const v of [x, y]) {
      const p = await po.create(
        w.boss,
        pv.purchaseOrder.parse({
          supplier_id: s.supplierId,
          warehouse_id: w.warehouse.id,
          lines: [{ variant_id: v.id, quantity: 5, unit_cost_minor: 100 }],
        }),
      );
      for (const st of ["approved", "sent"] as const) await po.staffMove(w.boss, p.id, st, "");
      for (const st of ["accepted", "in_procurement", "ready_to_ship"] as const) await po.supplierMove(s, p.id, st, "");
      ids.push((await w.sql`select id from po_lines where purchase_order_id = ${p.id}`)[0]!.id);
    }
    const h = await shipments.create(
      s,
      pv.shipment.parse({ lines: ids.map((po_line_id) => ({ po_line_id, quantity: 5 })) }),
    );
    await expect(
      shipments.create(s, pv.shipment.parse({ lines: [{ po_line_id: ids[0], quantity: 1 }] })),
    ).rejects.toThrow("Only 0");
    await shipments.move(s, h.id, "cancelled", "");
    expect((await w.sql`select sum(shipped)::int as n from po_lines where id = any(${ids})`)[0]!.n).toBe(0);
  });
  it("matches with tolerances, catches price and double billing, and guards credits", async () => {
    const v = await w.product(s, "MATCH");
    const { po: p, shipment } = await w.delivered(s, [{ variant_id: v.id, quantity: 100, unit_cost_minor: 10000 }]);
    const [sl] = await w.lineOf(shipment.id);
    await receive(
      w.boss,
      shipment.id,
      pv.receipt.parse({
        idempotency_key: "match-receipt",
        lines: [{ shipment_line_id: sl, bin_id: w.bin, accepted: 100 }],
      }),
    );
    const [pl] = await w.sql`select id from po_lines where purchase_order_id = ${p.id}`;
    const bill = (no: string, quantity: number, unit: number, other = 0) =>
      bills.submit(
        s,
        pv.bill.parse({
          purchase_order_id: p.id,
          supplier_invoice_number: no,
          invoice_date: "2026-02-01",
          other_charges_minor: other,
          lines: [{ po_line_id: pl!.id, quantity, unit_cost_minor: unit }],
        }),
      );
    const good = await bill("M1", 60, 10000);
    expect(good.status).toBe("matched");
    await expect(bill("M1", 1, 1)).rejects.toMatchObject({ code: "23505" });
    const dear = await bill("M2", 40, 10100, 5000);
    expect(dear.status).toBe("on_hold");
    expect(
      (await w.sql`select type, difference_minor from match_exceptions where bill_id = ${dear.id} order by type`).map(
        (e) => [e.type, e.difference_minor],
      ),
    ).toEqual([
      ["other_charges", 5000],
      ["price", 4000],
    ]);
    await w.sql`update businesses set settings = settings || '{"matchPriceToleranceBp":100}'::jsonb`;
    await bills.rematch(w.boss, dear.id);
    expect(
      (await w.sql`select type from match_exceptions where bill_id = ${dear.id} and status = 'open'`).map(
        (e) => e.type,
      ),
    ).toEqual(["other_charges"]);
    const [e] = await w.sql`select id from match_exceptions where bill_id = ${dear.id} and status = 'open'`;
    await expect(bills.approve(w.boss, dear.id)).rejects.toThrow("cannot go from on hold to approved");
    await bills.resolve(w.boss, e!.id, { resolution: "accepted", note: "agreed freight" });
    expect((await w.sql`select status from supplier_bills where id = ${dear.id}`)[0]!.status).toBe("matched");
    const extra = await bill("M3", 10, 10000);
    expect(extra.status).toBe("on_hold");
    await bills.reject(w.boss, extra.id, "already billed");
    await bills.approve(w.boss, good.id);
    const c = await bills.addCredit(w.boss, good.id, { amount_minor: 700_000, reason: "x", return_id: null });
    await expect(bills.decideCredit(w.boss, c.id, true)).rejects.toThrow("larger than");
    await bills.decideCredit(w.boss, c.id, false);
    const pay = (key: string, amount: number) =>
      bills.recordPayment(
        w.boss,
        pv.payment.parse({
          idempotency_key: key,
          bill_id: good.id,
          amount_minor: amount,
          method: "wire",
          reference: "r",
          paid_on: "2026-02-03",
        }),
      );
    const both = await Promise.allSettled([pay("pay-race-1", 400_000), pay("pay-race-2", 400_000)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(po.staffMove(w.boss, p.id, "closed", "")).rejects.toThrow("every bill is paid");
    await w.sql`update businesses set settings = settings - 'matchPriceToleranceBp'`;
  });
  it("can require a second person to approve", async () => {
    await w.sql`update businesses set settings = '{"separateApprover":true}'`;
    const v = await w.product(s, "TWO");
    const p = await po.create(
      w.boss,
      pv.purchaseOrder.parse({
        supplier_id: s.supplierId,
        warehouse_id: w.warehouse.id,
        lines: [{ variant_id: v.id, quantity: 1, unit_cost_minor: 100 }],
      }),
    );
    await expect(po.staffMove(w.boss, p.id, "approved", "")).rejects.toMatchObject({ status: 403 });
    await po.staffMove(await w.staff("second@alankara.test", ["procurement"]), p.id, "approved", "");
    await w.sql`update businesses set settings = '{}'`;
  });
});

describe("Shopify orders", () => {
  it("rejects forged messages and messages from other shops", async () => {
    const m = w.providers.webhook("orders/create", { id: 1 }, "wrong");
    await expect(shopify.acceptWebhook(Buffer.from(m.body), new Headers(m.headers))).rejects.toMatchObject({
      status: 401,
    });
    const good = w.providers.webhook("orders/create", { id: 1 });
    await expect(shopify.acceptWebhook(Buffer.from(good.body + " "), new Headers(good.headers))).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      shopify.acceptWebhook(
        Buffer.from(good.body),
        new Headers({ ...good.headers, "x-shopify-shop-domain": "other.myshopify.com" }),
      ),
    ).rejects.toMatchObject({ status: 401 });
  });
  it("20 copies of a new order at once make one order and one reservation", async () => {
    const l = await live(10);
    const o = w.providers.placeOrder({ variantId: l.shopVariant, sku: l.v.sku, quantity: 3, unit: 2000 });
    await Promise.all(Array.from({ length: 20 }, () => shopify.importOrder(o.id)));
    expect((await w.sql`select count(*)::int as n from orders where external_id = ${o.id}`)[0]!.n).toBe(1);
    expect(await stock(l.v)).toEqual({ on_hand: 10, reserved: 3, available: 7 });
    expect(l.free()).toBe(7);
  });
  it("payment confirmed later, and an older copy arriving afterwards changes nothing", async () => {
    const l = await live(5);
    const { o, id } = await buy(l, 1, { status: "PENDING" });
    expect((await row(id)).status).toBe("payment_pending");
    await expect(orders.step(w.boss, id, "picking", "")).rejects.toThrow("cannot go from payment pending");
    const old = structuredClone(o);
    w.providers.pay(o, 88);
    await shopify.importOrder(o.id);
    expect(await row(id)).toMatchObject({ status: "payment_confirmed", payment_status: "paid", fees_minor: 88 });
    w.providers.orders.set(o.id, old);
    expect(await shopify.importOrder(o.id)).toMatchObject({ ignored: true });
    expect((await row(id)).payment_status).toBe("paid");
  });
  it("cancellation gives stock back once, on both sides", async () => {
    const l = await live(8);
    const { o, id } = await buy(l, 3);
    await orders.requestCancel(w.boss, id, "customer asked");
    expect((await row(id)).status).toBe("payment_confirmed");
    await jobs.sendToShopify();
    await shopify.importOrder(o.id);
    await shopify.importOrder(o.id);
    await jobs.sendToShopify();
    expect(await row(id)).toMatchObject({ status: "cancelled", exception: "" });
    expect(await stock(l.v)).toEqual({ on_hand: 8, reserved: 0, available: 8 });
    expect(l.free()).toBe(8);
    expect(
      (await w.sql`select count(*)::int as n from refunds where order_id = ${id} and status = 'completed'`)[0]!.n,
    ).toBe(1);
  });
  it("ships in two parcels", async () => {
    const l = await live(10);
    const { id } = await buy(l, 5);
    await shipAll(id, 2);
    expect(await row(id)).toMatchObject({ status: "shipped", fulfillment_status: "partial" });
    expect(await stock(l.v)).toEqual({ on_hand: 8, reserved: 3, available: 5 });
    const [line] = await w.sql`select id from order_lines where order_id = ${id}`;
    await expect(orders.pack(w.boss, id, { lines: [{ order_line_id: line!.id, quantity: 4 }] })).rejects.toThrow(
      "Only 3",
    );
    await shipPart(id, 3);
    expect(await row(id)).toMatchObject({ fulfillment_status: "fulfilled" });
    expect(await jobs.sendToShopify()).toMatchObject({ failed: 0 });
    expect(l.free()).toBe(5);
    for (const f of await w.sql`select id from fulfillments where order_id = ${id}`) await orders.deliver(w.boss, f.id);
    expect((await row(id)).status).toBe("delivered");
  });
  it("return, inspection and refund: good units return to stock, the refund completes once", async () => {
    const l = await live(10);
    const { o, id } = await buy(l, 4, { fee: 100 });
    await shipAll(id, 4);
    await jobs.sendToShopify();
    const [line] = await w.sql`select id from order_lines where order_id = ${id}`;
    const r = await orders.requestReturn(w.boss, id, {
      reason: "changed mind",
      lines: [{ order_line_id: line!.id, quantity: 3 }],
    });
    await expect(
      orders.requestReturn(w.boss, id, { reason: "x", lines: [{ order_line_id: line!.id, quantity: 2 }] }),
    ).rejects.toThrow("Only 1");
    await orders.moveReturn(w.boss, r.id, "approved");
    await orders.moveReturn(w.boss, r.id, "received");
    const [rl] = await w.sql`select id from customer_return_lines where return_id = ${r.id}`;
    await orders.inspectReturn(w.boss, r.id, { bin_id: w.bin, lines: [{ line_id: rl!.id, restocked: 2, damaged: 1 }] });
    expect(await stock(l.v)).toEqual({ on_hand: 8, reserved: 0, available: 8 });
    await expect(
      orders.requestRefund(w.boss, id, {
        idempotency_key: crypto.randomUUID(),
        amount_minor: 8001,
        reason: "x",
        return_id: null,
      }),
    ).rejects.toThrow("more than");
    await orders.requestRefund(w.boss, id, {
      idempotency_key: crypto.randomUUID(),
      amount_minor: 6000,
      reason: "3 returned",
      return_id: r.id,
    });
    await expect(
      orders.requestRefund(w.boss, id, {
        idempotency_key: crypto.randomUUID(),
        amount_minor: 2001,
        reason: "x",
        return_id: null,
      }),
    ).rejects.toThrow("more than");
    expect((await row(id)).refunded_minor).toBe(0);
    await jobs.sendToShopify();
    await shopify.importOrder(o.id);
    await shopify.importOrder(o.id);
    expect(await row(id)).toMatchObject({
      refunded_minor: 6000,
      payment_status: "partially_refunded",
      return_status: "completed",
    });
    expect(
      (
        await w.sql`select count(*)::int as n from financial_events where type = 'customer.refund.completed' and refs ->> 'order' = ${(await row(id)).number}`
      )[0]!.n,
    ).toBe(1);
    expect(l.free()).toBe(8);
    const p = await read(w.boss, (tx) =>
      reports.orderProfit(tx, id, {
        from: "2000-01-01",
        to: "2100-01-01",
        category: null,
        product: null,
        supplier: null,
        warehouse: null,
        timezone: "UTC",
      }),
    );
    expect(p).toEqual({ sales: 2000, cogs: 1000, fees: 100, label: 400, contribution: 500 });
  });
  it("a refund sent again after a lost answer is one refund", async () => {
    const l = await live(5);
    const { id } = await buy(l, 2);
    const ask = { idempotency_key: crypto.randomUUID(), amount_minor: 500, reason: "late", return_id: null };
    const [a, b] = await Promise.all([orders.requestRefund(w.boss, id, ask), orders.requestRefund(w.boss, id, ask)]);
    expect(b.id).toBe(a.id);
    await expect(orders.requestRefund(w.boss, id, { ...ask, amount_minor: 700 })).rejects.toThrow("already saved");
    await jobs.sendToShopify();
    expect((await orders.requestRefund(w.boss, id, ask)).id).toBe(a.id);
    await jobs.sendToShopify();
    expect(
      (await w.sql`select status, amount_minor from refunds where order_id = ${id}`).map((r) => ({ ...r })),
    ).toEqual([{ status: "completed", amount_minor: 500 }]);
    expect((await row(id)).refunded_minor).toBe(500);
  });
  it("our refund and Shopify's own message about it are recognised as one", async () => {
    const l = await live(3);
    const { o, id } = await buy(l, 1);
    await orders.requestRefund(w.boss, id, {
      idempotency_key: crypto.randomUUID(),
      amount_minor: 500,
      reason: "late",
      return_id: null,
    });
    await write(SYSTEM, async (tx) => {
      const [r] = await base.list(tx, "refunds", { order_id: id });
      await base.setStatus(tx, "refunds", r!.id, "processing");
    });
    w.providers.addRefund(o, 500);
    await shopify.importOrder(o.id);
    expect((await w.sql`select status from refunds where order_id = ${id}`).map((r) => r.status)).toEqual([
      "completed",
    ]);
    await w.sql`update outbox set status = 'cancelled' where type = 'refund.create' and status = 'pending'`;
  });
  it("replacement ships as a free order", async () => {
    const l = await live(5);
    const { id } = await buy(l, 1);
    await shipAll(id, 1);
    const [line] = await w.sql`select id from order_lines where order_id = ${id}`;
    const r = await orders.requestReturn(w.boss, id, {
      reason: "broken",
      lines: [{ order_line_id: line!.id, quantity: 1 }],
    });
    for (const st of ["approved", "received"] as const) await orders.moveReturn(w.boss, r.id, st);
    const [rl] = await w.sql`select id from customer_return_lines where return_id = ${r.id}`;
    await orders.inspectReturn(w.boss, r.id, { bin_id: w.bin, lines: [{ line_id: rl!.id, restocked: 0, damaged: 1 }] });
    const o = await orders.replace(w.boss, r.id);
    expect(await stock(l.v)).toEqual({ on_hand: 4, reserved: 1, available: 3 });
    await shipAll(o.id, 1);
    await jobs.sendToShopify();
    expect(l.free()).toBe(3);
  });
  it("an order for more than we hold is flagged, then filled when goods arrive", async () => {
    const l = await live(2);
    const { id } = await buy(l, 5);
    expect((await row(id)).exception).toContain("Short of stock: 3");
    expect(await stock(l.v)).toEqual({ on_hand: 2, reserved: 2, available: 0 });
    await add(l.v, 4);
    expect(await stock(l.v)).toEqual({ on_hand: 6, reserved: 5, available: 1 });
    expect((await row(id)).exception).toBe("");
  });
  it("an unknown SKU is held back until it is matched", async () => {
    const o = w.providers.placeOrder({
      variantId: "gid://shopify/ProductVariant/1",
      sku: "LATE-1",
      quantity: 1,
      unit: 100,
    });
    const { id } = await shopify.importOrder(o.id);
    expect((await row(id)).exception).toContain("LATE-1");
    await expect(orders.step(w.boss, id, "picking", "")).rejects.toThrow("Match every line");
    const v = await w.product(s, "LATE-1");
    await add(v, 1);
    expect((await orders.rematchLines(w.boss, id)).exception).toBe("");
    expect((await stock(v))!.reserved).toBe(1);
  });
  it("a sale that happened while we were counting is not overwritten", async () => {
    const l = await live(10);
    const o = w.providers.placeOrder({ variantId: l.shopVariant, sku: l.v.sku, quantity: 4, unit: 2000 });
    expect(l.free()).toBe(6);
    await add(l.v, 5);
    expect(await jobs.sendToShopify()).toMatchObject({ failed: 0 });
    expect((await w.sql`select count(*)::int as n from orders where external_id = ${o.id}`)[0]!.n).toBe(1);
    expect(await stock(l.v)).toEqual({ on_hand: 15, reserved: 4, available: 11 });
    expect(l.free()).toBe(11);
  });
  it("a label is bought once even with a double click", async () => {
    const l = await live(2);
    const { id } = await buy(l, 1);
    await orders.step(w.boss, id, "picking", "");
    await orders.step(w.boss, id, "packing", "");
    const [line] = await w.sql`select id from order_lines where order_id = ${id}`;
    const f = await orders.pack(w.boss, id, { lines: [{ order_line_id: line!.id, quantity: 1 }] });
    const before = w.providers.labels;
    const both = await Promise.allSettled(
      [1, 2].map(() => buyLabel(w.boss, f.id, { rate_id: "rate_1", carrier: "USPS", amount_minor: 500 })),
    );
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(w.providers.labels - before).toBe(1);
  });
  it("payouts are recorded once", async () => {
    await shopify.importPayouts();
    await shopify.importPayouts();
    expect(
      (await w.sql`select amount_minor from financial_events where type = 'shopify.payout.received'`).map(
        (e) => e.amount_minor,
      ),
    ).toEqual([3852]);
  });
  it("registers each webhook once", async () => {
    expect((await shopify.registerWebhooks(w.boss)).added).toHaveLength(8);
    expect((await shopify.registerWebhooks(w.boss)).added).toHaveLength(0);
  });
});

describe("when a provider fails", () => {
  it("Shopify down: work waits, then goes through without repeating", async () => {
    const l = await live(5);
    w.providers.down.shopify = true;
    await add(l.v, 1);
    expect(await jobs.sendToShopify()).toMatchObject({ sent: 0, failed: 1 });
    const [r] = await w.sql`select status, attempts, error_history from outbox where status = 'failed'`;
    expect(r).toMatchObject({ status: "failed", attempts: 1 });
    expect(r!.error_history[0].message).toContain("503");
    w.providers.down.shopify = false;
    expect((await jobs.sendToShopify()).sent).toBe(0);
    await jobs.retry(w.boss, "outbox", null);
    expect(await jobs.sendToShopify()).toEqual({ sent: 1, failed: 0 });
    expect(l.free()).toBe(6);
  });
  it("Books: down, no confirmation, and a lost answer never count as delivered, and never post twice", async () => {
    await jobs.sendToBooks();
    const v = await w.product(s, "BOOKS");
    await add(v, 1);
    const last = async () => (await w.sql`select * from financial_events order by created_at desc limit 1`)[0]!;
    w.providers.down.books = true;
    expect(await jobs.sendToBooks()).toEqual({ sent: 0, failed: 1 });
    expect(await last()).toMatchObject({ status: "failed", retry_count: 1, books_reference: null });
    w.providers.down.books = false;
    w.providers.down.booksNoReference = true;
    await jobs.retry(w.boss, "financial_events", (await last()).id);
    await jobs.sendToBooks();
    expect((await last()).status).toBe("failed");
    w.providers.down.booksNoReference = false;
    const size = w.providers.books.size;
    w.providers.down.booksLosesAnswer = true;
    await jobs.retry(w.boss, "financial_events", null);
    await jobs.sendToBooks();
    expect((await last()).status).toBe("failed");
    w.providers.down.booksLosesAnswer = false;
    expect(await jobs.reconcileBooks()).toMatchObject({ confirmed: 1 });
    expect(await last()).toMatchObject({ status: "delivered" });
    expect((await last()).books_reference).toMatch(/^JE-/);
    expect(w.providers.books.size).toBe(size);
    expect((await last()).error_history).toHaveLength(3);
  });
  it("two workers never send the same item twice", async () => {
    const v = await w.product(s, "WORKERS");
    for (let i = 0; i < 8; i++) await add(v, 1);
    const before = w.providers.books.size;
    const [x, y] = await Promise.all([jobs.sendToBooks(), jobs.sendToBooks()]);
    expect(x.sent + y.sent).toBe(8);
    expect(w.providers.books.size - before).toBe(8);
  });
  it("a refused refund is shown as failed and can be tried again", async () => {
    const l = await live(2);
    const { o, id } = await buy(l, 1);
    await orders.requestRefund(w.boss, id, {
      idempotency_key: crypto.randomUUID(),
      amount_minor: 2000,
      reason: "x",
      return_id: null,
    });
    const t = o.transactions;
    o.transactions = [];
    await jobs.sendToShopify();
    expect((await w.sql`select status, error from refunds where order_id = ${id}`)[0]).toMatchObject({
      status: "failed",
    });
    expect((await row(id)).refunded_minor).toBe(0);
    o.transactions = t;
    await jobs.retry(w.boss, "outbox", null);
    await jobs.sendToShopify();
    expect((await w.sql`select status from refunds where order_id = ${id}`)[0]!.status).toBe("completed");
  });
});
