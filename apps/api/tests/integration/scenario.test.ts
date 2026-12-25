/** The 28 steps of the definition of done, run through the real services against a real Postgres database. */
import { afterAll, beforeAll, expect, it } from "vitest";
import * as bills from "@/services/bills";
import * as chat from "@/services/assistant/chat";
import * as drafts from "@/services/drafts";
import * as costing from "@/services/costing";
import * as jobs from "@/services/jobs";
import * as orders from "@/services/orders";
import * as po from "@/services/purchase-orders";
import * as proposals from "@/services/proposals";
import { receive } from "@/services/receiving";
import * as admin from "@/services/admin";
import * as shipments from "@/services/shipments";
import * as shopify from "@/services/shopify";
import * as sourcing from "@/services/sourcing";
import * as reports from "@/repositories/reports";
import { read } from "@/repositories/db";
import { invoicePdf, purchaseOrderPdf } from "@/services/documents";
import type { Actor } from "@alankara/shared/types/actor";
import * as v from "@/validators/suppliers";
import * as pv from "@/validators/purchasing";
import { LOCATION } from "../support/providers";
import { routes } from "@/controllers";
import { get } from "../support/api";
import { world, type World } from "../support/setup";

let w: World, supplier: Actor, poId: string, shipmentId: string, billId: string, orderId: string, parcelId: string;
const products: string[] = [];
let variant: { id: string; product_id: string; sku: string };
const stock = async () =>
  (await w.sql`select on_hand, reserved, available from variant_stock where variant_id = ${variant.id}`)[0];
const deliver = async (topic: string, id: string, webhookId?: string) => {
  const m = w.providers.webhook(topic, { id: Number(id.split("/").pop()) }, undefined, webhookId);
  return shopify.acceptWebhook(Buffer.from(m.body), new Headers(m.headers));
};
beforeAll(async () => {
  w = await world("alankara_scenario");
});
afterAll(() => w?.stop());

it("1-2 invites a supplier, who registers", async () => {
  supplier = await w.supplier("ravi@supplier.test");
  expect(supplier.supplierId).toBeTruthy();
  expect(supplier.roles).toEqual([]);
});
it("2-3 supplier submits 10 products with sourcing details and prices", async () => {
  for (let i = 1; i <= 10; i++) {
    const p = await proposals.save(
      supplier,
      null,
      v.proposal.parse({
        name: `Kondapalli toy ${i}`,
        category: "Handicrafts",
        manufacturer: "Kondapalli artisans",
        source_location: "Kondapalli, Andhra Pradesh",
        unit_cost_minor: 35000,
        moq: 20,
        lead_time_days: 15,
        weight_g: 300,
        supplier_sku: `K${i}`,
      }),
    );
    await proposals.move(supplier, p.id, "submitted");
    products.push(p.id);
  }
  await w.sql`insert into documents (owner_type, owner_id, kind, filename, mime, size_bytes, path, uploaded, supplier_visible, supplier_id) values ('proposal', ${products[0]!}, 'photo', 'toy.jpg', 'image/jpeg', 5, 'supplier/toy.jpg', true, true, ${supplier.supplierId})`;
  w.providers.files.set("supplier/toy.jpg", { body: Buffer.from("photo"), type: "image/jpeg" });
});
it("4 approves five products", async () => {
  for (let i = 0; i < 5; i++)
    await proposals.decide(w.boss, products[i]!, { approve: true, note: "", sku: `KON-${i + 1}` });
  expect((await w.sql`select count(*)::int as n from proposals where status = 'approved'`)[0]!.n).toBe(5);
  variant = (await w.sql`select * from variants where sku = 'KON-1'`)[0] as never;
});
it("5-7 orders 100 units, supplier accepts and reports progress", async () => {
  const p = await po.create(
    w.boss,
    pv.purchaseOrder.parse({
      supplier_id: supplier.supplierId,
      warehouse_id: w.warehouse.id,
      advance_bp: 3000,
      lines: [{ variant_id: variant.id, quantity: 100, unit_cost_minor: 35000 }],
    }),
  );
  poId = p.id;
  expect(p.number).toBe("PO-00001");
  expect(p.total_minor).toBe(3_500_000);
  await expect(po.supplierMove(supplier, poId, "accepted", "")).rejects.toThrow("cannot go from draft to accepted");
  await po.staffMove(w.boss, poId, "approved", "");
  await po.staffMove(w.boss, poId, "sent", "");
  expect((await purchaseOrderPdf(supplier, poId)).bytes.length).toBeGreaterThan(1000);
  await po.supplierMove(supplier, poId, "accepted", "");
  await po.milestone(supplier, poId, { title: "Carving finished", percent: 60, note: "" });
  expect((await w.sql`select status from purchase_orders`)[0]!.status).toBe("in_procurement");
  await po.supplierMove(supplier, poId, "ready_to_ship", "");
});
it("8 supplier's invoice waits until the goods are counted", async () => {
  const [line] = await w.sql`select id from po_lines where purchase_order_id = ${poId}`;
  const b = await bills.submit(
    supplier,
    pv.bill.parse({
      purchase_order_id: poId,
      supplier_invoice_number: "HH-101",
      invoice_date: "2026-02-01",
      lines: [{ po_line_id: line!.id, quantity: 100, unit_cost_minor: 35000 }],
    }),
  );
  billId = b.id;
  expect(b.status).toBe("submitted");
  await expect(bills.approve(w.boss, billId)).rejects.toThrow("cannot go from submitted to approved");
});
it("9 records an advance once, even when sent twice", async () => {
  const input = pv.payment.parse({
    idempotency_key: "advance-001",
    purchase_order_id: poId,
    amount_minor: 1_050_000,
    method: "Bank wire",
    reference: "UTR1",
    paid_on: "2026-02-02",
  });
  const [a, b] = await Promise.all([bills.recordPayment(w.boss, input), bills.recordPayment(w.boss, input)]);
  expect(a.id).toBe(b.id);
  expect((await w.sql`select count(*)::int as n from supplier_payments`)[0]!.n).toBe(1);
});
it("10-11 ships 100 units, documents required", async () => {
  const [line] = await w.sql`select id from po_lines where purchase_order_id = ${poId}`;
  const s = await shipments.create(
    supplier,
    pv.shipment.parse({
      origin: "Hyderabad",
      carrier: "DHL",
      airway_bill: "AWB1",
      cartons: 4,
      weight_g: 32000,
      lines: [{ po_line_id: line!.id, quantity: 100 }],
    }),
  );
  shipmentId = s.id;
  await expect(shipments.move(supplier, s.id, "dispatched", "")).rejects.toThrow("commercial invoice");
  for (const kind of ["commercial_invoice", "packing_list"]) {
    const u = await admin.startUpload(supplier, {
      owner_type: "shipment",
      owner_id: s.id,
      kind,
      filename: `${kind}.pdf`,
      mime: "application/pdf",
      size_bytes: 5,
    });
    await expect(admin.finishUpload(supplier, u.document_id)).rejects.toThrow("not arrived");
    w.providers.files.set(u.upload.path, { body: Buffer.from("%PDF-"), type: "application/pdf" });
    await admin.finishUpload(supplier, u.document_id);
  }
  await shipments.move(supplier, s.id, "dispatched", "");
  await shipments.move(supplier, s.id, "in_transit", "");
  await expect(shipments.move(supplier, s.id, "customs_clearance", "")).rejects.toThrow("warehouse team");
  await shipments.move(w.boss, s.id, "customs_clearance", "");
  await expect(shipments.move(w.boss, s.id, "released", "")).rejects.toThrow("compliance");
  await shipments.reviewCompliance(w.boss, s.id, { status: "cleared", notes: "Wooden toys, checked" });
  await shipments.move(w.boss, s.id, "released", "");
  await shipments.move(w.boss, s.id, "delivered", "");
});
it("12-14 receives 100, accepts 95; only 95 become sellable, once", async () => {
  const [line] = await w.lineOf(shipmentId);
  const input = pv.receipt.parse({
    idempotency_key: "receipt-001",
    lines: [{ shipment_line_id: line, bin_id: w.bin, accepted: 95, damaged: 5 }],
  });
  const both = await Promise.all([receive(w.boss, shipmentId, input), receive(w.boss, shipmentId, input)]);
  expect(both.map((r) => r.repeated).sort()).toEqual([false, true]);
  expect(await stock()).toEqual({ on_hand: 95, reserved: 0, available: 95 });
  expect((await w.sql`select status from shipments`)[0]!.status).toBe("inspected");
  expect((await w.sql`select status from purchase_orders`)[0]!.status).toBe("received");
});
it("15 the bill for 100 is held, then settled by an approved credit for 5", async () => {
  expect((await w.sql`select status from supplier_bills`)[0]!.status).toBe("on_hold");
  const [e] = await w.sql`select * from match_exceptions where status = 'open'`;
  expect(e).toMatchObject({ type: "quantity", difference_minor: 175_000 });
  const r = await bills.resolve(w.boss, e!.id, { resolution: "credit", note: "5 arrived broken" });
  expect((await w.sql`select status from supplier_bills`)[0]!.status).toBe("on_hold");
  await bills.decideCredit(w.boss, r.credit_id!, true);
  expect((await w.sql`select status from supplier_bills`)[0]!.status).toBe("matched");
  const b = await bills.approve(w.boss, billId);
  expect(b).toMatchObject({ status: "partially_paid", paid_minor: 1_050_000, credited_minor: 175_000 });
});
it("16 landed cost is shared to the cent and finalized", async () => {
  for (const [type, amount] of [
    ["freight", 15000],
    ["customs", 5000],
    ["packaging", 3000],
    ["other", 2000],
  ] as const)
    await shipments.addCost(w.boss, shipmentId, pv.cost.parse({ type, amount_minor: amount, cost_date: "2026-02-10" }));
  const run = await costing.runLandedCost(w.boss, shipmentId, { finalize: true, absorb_losses: false });
  // 95 x 350 INR x 0.012 = 399.00 USD, plus 250.00 of expenses.
  expect(run).toMatchObject({ purchase_minor: 39900, expenses_minor: 25000, total_minor: 64900 });
  expect(run.lines[0]!.unit_cost_minor).toBe("683.1579");
  await expect(costing.runLandedCost(w.boss, shipmentId, { finalize: true, absorb_losses: false })).rejects.toThrow(
    "already final",
  );
});
it("17 sets a selling price with its margin snapshot", async () => {
  const p = await costing.setPrice(w.boss, variant.id, { price_minor: 1999, reason: "launch" });
  expect(p.result!.contributionMinor).toBe(728);
  expect((await w.sql`select * from price_history`).length).toBe(1);
});
it("18 publishes to Shopify with stock, photo and collection", async () => {
  await expect(async () => shopify.requestPublish(w.boss, variant.product_id)).rejects.toThrow("compliance");
  await admin.saveProduct(w.boss, variant.product_id, {
    name: "Kondapalli toy",
    description: "Carved by hand.",
    category: "Handicrafts",
    brand: "",
    origin_country: "IN",
    hs_code: "9503.00",
    status: "active",
    compliance_status: "cleared",
    compliance_notes: "",
  });
  await expect(shopify.requestPublish(w.boss, variant.product_id)).rejects.toThrow("location");
  await shopify.mapLocation(w.boss, { warehouse_id: w.warehouse.id, location_id: LOCATION });
  await shopify.requestPublish(w.boss, variant.product_id);
  expect(await jobs.sendToShopify()).toEqual({ sent: 2, failed: 0 });
  const [p] = [...w.providers.products.values()];
  expect(p).toMatchObject({ title: "Kondapalli toy", status: "ACTIVE", productType: "Handicrafts" });
  expect(p!.files).toHaveLength(1);
  expect([...w.providers.available.values()]).toEqual([95]);
});
it("19-20 a customer buys two; free stock is 93 on both sides, exactly once", async () => {
  const [p] = [...w.providers.products.values()];
  const o = w.providers.placeOrder({
    variantId: p!.variants[0].id,
    sku: "KON-1",
    quantity: 2,
    unit: 1999,
    shipping: 500,
    tax: 344,
    fee: 171,
  });
  await deliver("orders/create", o.id, "wh-1");
  expect(await deliver("orders/create", o.id, "wh-1")).toEqual({ stored: false });
  await deliver("orders/paid", o.id);
  await deliver("orders/updated", o.id);
  expect(await jobs.handleWebhooks()).toEqual({ sent: 3, failed: 0 });
  await jobs.sendToShopify();
  await jobs.runJob("inventory");
  expect(await stock()).toEqual({ on_hand: 95, reserved: 2, available: 93 });
  expect([...w.providers.available.values()]).toEqual([93]);
  expect(w.providers.writes.filter((x) => x.name === "SetAvailable")).toHaveLength(0);
  const [order] = await w.sql`select * from orders`;
  orderId = order!.id;
  expect(order).toMatchObject({
    status: "payment_confirmed",
    invoice_number: "INV-00001",
    total_minor: 4842,
    fees_minor: 171,
    exception: "",
  });
});
it("21-22 picks, packs and ships; Shopify gets the tracking", async () => {
  await orders.step(w.boss, orderId, "picking", "");
  await orders.step(w.boss, orderId, "packing", "");
  const [line] = await w.sql`select id from order_lines`;
  const f = await orders.pack(w.boss, orderId, { lines: [{ order_line_id: line!.id, quantity: 2 }] });
  parcelId = f.id;
  const input = {
    carrier: "USPS",
    tracking_number: "9400",
    tracking_url: "https://tools.usps.com/x",
    shipping_cost_minor: 500,
  };
  const twice = await Promise.allSettled([orders.ship(w.boss, f.id, input), orders.ship(w.boss, f.id, input)]);
  expect(twice.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(await stock()).toEqual({ on_hand: 93, reserved: 0, available: 93 });
  expect(await jobs.sendToShopify()).toEqual({ sent: 1, failed: 0 });
  expect([...w.providers.orders.values()][0]!.fulfillments[0].trackingInfo[0].number).toBe("9400");
  await orders.deliver(w.boss, parcelId);
  expect((await jobs.sendToShopify()).sent).toBe(1);
});
it("23 the customer invoice is a PDF", async () => {
  const i = await invoicePdf(w.boss, orderId);
  expect(i.filename).toBe("INV-00001.pdf");
  expect(Buffer.from(i.bytes).subarray(0, 5).toString()).toBe("%PDF-");
});
it("24 records the rest of what the supplier is owed", async () => {
  await admin.saveRate(w.boss, { currency: "INR", rate_date: "2026-03-01", usd_per_unit: "0.0121" });
  const pay = (amount: number, key: string) =>
    bills.recordPayment(
      w.boss,
      pv.payment.parse({
        idempotency_key: key,
        bill_id: billId,
        amount_minor: amount,
        method: "Bank wire",
        reference: "UTR2",
        paid_on: "2026-03-01",
      }),
    );
  await expect(pay(2_275_001, "final-over")).rejects.toThrow("still owed");
  await pay(2_275_000, "final-001");
  expect((await w.sql`select status from supplier_bills`)[0]!.status).toBe("paid");
  await po.staffMove(w.boss, poId, "closed", "");
});
it("25 every financial event reaches Books with its reference", async () => {
  expect((await jobs.sendToBooks()).failed).toBe(0);
  const rows = await w.sql`select type, count(*)::int as n from financial_events group by 1 order by 1`;
  const by = Object.fromEntries(rows.map((r) => [r.type, r.n]));
  expect(by).toEqual({
    "customer.payment.received": 1,
    "customs.recorded": 1,
    "foreign_exchange.adjustment": 1,
    "freight.recorded": 3,
    "inventory.adjusted": 1,
    "inventory.received": 1,
    "order.fulfilled": 1,
    "sales.invoice.created": 1,
    "shopify.fee.recorded": 1,
    "supplier.advance.recorded": 1,
    "supplier.bill.created": 1,
    "supplier.credit.created": 1,
    "supplier.payment.recorded": 1,
  });
  expect(
    (
      await w.sql`select count(*)::int as n from financial_events where status <> 'delivered' or books_reference is null`
    )[0]!.n,
  ).toBe(0);
  expect(w.providers.books.size).toBe(15);
  expect(
    (await w.sql`select usd_minor from financial_events where type = 'foreign_exchange.adjustment'`)[0]!.usd_minor,
  ).toBe(228); // 22,750 INR x 0.0001, rounded per leg
});
it("26 the dashboard agrees with the books", async () => {
  const d = await read(w.boss, (tx) =>
    reports.dashboard(tx, {
      from: "2026-01-01",
      to: "2030-01-01",
      category: null,
      product: null,
      supplier: null,
      warehouse: null,
      timezone: "America/Phoenix",
    }),
  );
  // Sales 39.98 + 5.00 shipping; cost 2 x 6.831579; fee 1.71; label 5.00.
  expect(d).toMatchObject({
    sales: 4498,
    gross_profit: 3132,
    contribution: 2461,
    on_hand: 93,
    value: 63534,
    purchases: 42000,
    advances: 0,
    bills_owed: 0,
    pending_pos: 0,
    in_transit: 0,
    to_fulfill: 0,
    books_waiting: 0,
    shopify_failures: 0,
    books_failures: 0,
    orders: 1,
    units: 2,
    orders_unpaid: 0,
    orders_to_ship: 0,
    stock_ok: 1,
    stock_low: 0,
    stock_out: 0,
  });
});
it("27 replaying every webhook changes nothing", async () => {
  const count = async () =>
    (
      await w.sql`select (select count(*) from orders)::int as orders, (select count(*) from inventory_movements)::int as moves, (select count(*) from financial_events)::int as events, (select count(*) from reservations)::int as holds`
    )[0];
  const before = await count();
  const [o] = [...w.providers.orders.values()];
  for (const t of ["orders/create", "orders/paid", "orders/updated", "orders/create"]) await deliver(t, o!.id);
  expect((await jobs.handleWebhooks()).failed).toBe(0);
  await jobs.runJob("orders");
  expect(await count()).toEqual(before);
  expect((await stock())!.available).toBe(93);
});
it("28 every important action is in the audit history, which cannot be edited", async () => {
  const actions = new Set((await w.sql`select action from audit_events`).map((r) => r.action));
  for (const a of [
    "supplier.invited",
    "supplier.registered",
    "supplier.approved",
    "proposal.submitted",
    "proposal.approved",
    "purchase_order.created",
    "purchase_order.approved",
    "purchase_order.sent",
    "purchase_order.accepted",
    "purchase_order.progress",
    "supplier_bill.submitted",
    "supplier_advance.recorded",
    "document.uploaded",
    "shipment.dispatched",
    "shipment.compliance_cleared",
    "receipt.posted",
    "match_exception.credit",
    "supplier_credit.approved",
    "supplier_bill.approved",
    "landed_cost.final",
    "price.changed",
    "product.published",
    "order.imported",
    "parcel.packed",
    "parcel.shipped",
    "parcel.delivered",
    "supplier_payment.recorded",
    "purchase_order.closed",
  ])
    expect(actions, a).toContain(a);
  await expect(w.sql`update audit_events set action = 'x'`).rejects.toThrow("append-only");
  await expect(w.sql`delete from inventory_movements`).rejects.toThrow("append-only");
});
it("29 every read answers in its stated shape, with the whole story in the database", async () => {
  const id = async (table: string) => (await w.sql`select id from ${w.sql(table)} limit 1`)[0]!.id as string;
  const record: Record<string, string> = {
    "/suppliers/:id": supplier.supplierId!,
    "/proposals/:id": await id("proposals"),
    "/sourcing-requests/:id": await sourcing
      .createRequest(
        w.boss,
        v.sourcingRequest.parse({ title: "More", quantity: 5, supplier_ids: [supplier.supplierId] }),
      )
      .then((r) => r.id),
    "/purchase-orders/:id": poId,
    "/assistant/conversations/:id": (await chat.create(w.boss)).id,
    "/drafts/:id": (await drafts.start(w.boss, { kind: "shipment", title: "", data: {} })).id,
    "/shipments/:id": shipmentId,
    "/supplier-bills/:id": billId,
    "/products/:id": variant.product_id,
    "/orders/:id": orderId,
    "/collections/:id": await id("collections"),
    ...Object.fromEntries(["draft", "versions", "preview"].map((x) => [`/products/:id/${x}`, variant.product_id])),
  };
  const same: Record<string, string> = {
    products: "proposals",
    requests: "sourcing-requests",
    bills: "supplier-bills",
  };
  for (const r of routes.filter((x) => x.method === "GET" && !x.file && Array.isArray(x.access) === false)) {
    if (r.access === "public") continue;
    const name = r.path.split("/")[2]!,
      staffPath = r.path.startsWith("/supplier/") ? `/${same[name] ?? name}/:id` : r.path;
    const path = r.path.replace(":id", record[staffPath] ?? "").replace(":entity", "product");
    const answer = await get(r.access === "supplier" ? supplier : w.boss, path);
    expect(answer.status, path).toBe(200);
  }
  const order = (await get(w.boss, `/orders/${orderId}`)).data;
  expect(order.profit.contribution).toBeGreaterThan(0);
  const packer = await w.staff("packer@alankara.test", ["fulfillment"]),
    keeper = await w.staff("keeper@alankara.test", ["warehouse"]);
  expect((await get(packer, `/orders/${orderId}`)).data.profit).toBeNull();
  expect((await get(keeper, `/supplier-bills/${billId}`)).status).toBe(404);
  expect((await get(keeper, `/purchase-orders/${poId}`)).data.payments).toEqual([]);
});
