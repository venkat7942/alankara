import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { env } from "@/config/env";
import * as demo from "@/services/demo";
import * as acts from "@/services/demo/acts";
import { demoOptions } from "@/validators/demo";
import { world, type World } from "../support/setup";
import { shopTools } from "../support/shop";

/** The whole default set, made by the same services as the buttons, and removed again. */
vi.mock("next/server", () => ({ after: () => undefined }));
let w: World;
const { boss, call, ready } = shopTools(() => w);
const id = crypto.randomUUID();
const tables = async () => {
  const names =
    await w.sql`select tablename from pg_tables where schemaname = 'public' and tablename not in ('demo_batches','demo_records','audit_events')`;
  const out: Record<string, number> = {};
  for (const { tablename } of names) out[tablename] = (await w.sql`select count(*) n from ${w.sql(tablename)}`)[0]!.n;
  return out;
};
let before: Record<string, number>, files: number;
beforeAll(async () => {
  w = await world("alankara_demo");
  Object.assign(env(), { SHOPIFY_SHOP: undefined, BOOKS_EVENTS_URL: undefined });
});
afterAll(() => w?.stop());

describe("sample data", () => {
  it("is refused in a database with real records", async () => {
    const r = await call(w.boss, "POST", "/demo/batches", { id, options: {} });
    expect(r.status).toBe(409);
    expect(r.error.message).toMatch(/only for a practice database/);
    await w.sql`update businesses set is_demo = true`;
  });
  it("shows what it would make", async () => {
    expect(await boss("GET", "/demo")).toMatchObject({ is_demo: true, problem: "", batches: [] });
    const p = await boss("POST", "/demo/preview", {});
    const n = Object.fromEntries(p.counts.map((c: { label: string; count: number }) => [c.label, c.count]));
    expect(n).toMatchObject({
      Suppliers: 8,
      Warehouses: 2,
      Products: 60,
      "Purchase orders": 15,
      "Quick purchases": 5,
      "Supplier bills": 12,
      "Inbound shipments": 8,
      "Goods counted in": 6,
      Customers: 30,
      "Customer orders": 40,
      "Customer returns": 5,
      "Supplier disputes": 3,
    });
    expect(n["Sizes and colors to sell (SKUs)"]).toBeGreaterThanOrEqual(120);
  });
  it("makes the whole set, once", async () => {
    await ready("My own saree");
    before = await tables();
    files = [...w.providers.files.keys()].length;
    const options = demoOptions.parse({});
    await boss("POST", "/demo/batches", { id, options });
    await boss("POST", "/demo/batches", { id, options });
    let b = await demo.carry(w.boss, id, 5);
    while (b.status === "running") b = await demo.carry(w.boss, id, 20);
    expect(b.error).toBe("");
    expect(b.status).toBe("ready");
    expect(b.counts).toMatchObject({
      suppliers: 8,
      warehouses: 2,
      products: 60,
      purchase_orders: 20,
      supplier_bills: 12,
      shipments: 8,
      receipts: 6,
      customers: 30,
      orders: 40,
      customer_returns: 5,
      supplier_disputes: 3,
      proposals: 3,
    });
    expect((b.counts as Record<string, number>).variants).toBeGreaterThanOrEqual(120);
    expect((await w.sql`select count(*) n from outbox where status <> 'cancelled'`)[0]!.n).toBe(0);
  }, 240_000);
  it("covers every situation in the list", async () => {
    const n = async (q: string) => (await w.sql.unsafe(`select count(*) n from ${q}`))[0]!.n;
    const sample = "products where code !~ '^P' and name like 'Sample %'";
    expect(await n(`${sample} and web_status = 'published'`)).toBeGreaterThan(40);
    expect(await n(`${sample} and web_status = 'unpublished'`)).toBeGreaterThan(0);
    expect(await n(`${sample} and site_mode = 'coming_soon'`)).toBeGreaterThan(0);
    expect(await n(`${sample} and web_status = 'draft'`)).toBeGreaterThan(2);
    expect(await n("variants where sale_price_minor is not null")).toBeGreaterThan(2);
    const states = async (t: string) =>
      (await w.sql`select distinct status from ${w.sql(t)} order by 1`).map((r) => r.status);
    expect((await states("purchase_orders")).sort()).toEqual(
      ["accepted", "approved", "draft", "in_procurement", "ready_to_ship", "received", "sent", "shipped"].sort(),
    );
    expect((await states("orders")).sort()).toEqual([
      "cancelled",
      "delivered",
      "payment_confirmed",
      "picking",
      "ready_to_ship",
      "shipped",
    ]);
    expect((await states("customer_returns")).sort()).toEqual(["approved", "inspected", "refunded", "requested"]);
    expect((await states("supplier_disputes")).sort()).toEqual(["agreed", "open", "refused"]);
    expect((await states("supplier_bills")).sort()).toEqual(["on_hold", "paid", "partially_paid", "submitted"]);
    // The money and the stock agree with their histories.
    expect(
      await n(
        "(select 1 from variant_stock s left join (select variant_id, warehouse_id, sum(quantity) q from inventory_movements group by 1,2) m using (variant_id, warehouse_id) where s.on_hand <> coalesce(m.q, 0)) x",
      ),
    ).toBe(0);
  });
  it("names my own order on a sample product, and removes nothing until I choose", async () => {
    const [v] =
      await w.sql`select v.id, v.price_minor, v.product_id from variants v join products p on p.id = v.product_id join variant_stock s on s.variant_id = v.id where p.web_status = 'published' and p.site_mode = 'sell' and s.on_hand - s.reserved > 2 limit 1`;
    const [mine] =
      await w.sql`select v.sku, v.price_minor from variants v join products p on p.id = v.product_id where p.name = 'My own saree' limit 1`;
    const [p] = await w.sql`select sku from variants where id = ${v!.id}`;
    // One line is my product and one is a sample, so the order is mine.
    const o = await acts.sell(
      { name: "Real Person", email: "real@example.com", city: ["Phoenix", "AZ", "85001"] },
      [
        { sku: mine!.sku, title: "Mine", quantity: 1, unitPrice: mine!.price_minor },
        { sku: p!.sku, title: "Sample", quantity: 1, unitPrice: v!.price_minor },
      ],
      new Date(),
    );
    const stopped = await boss("POST", `/demo/batches/${id}/reset`, {});
    expect(stopped.removed).toBe(false);
    expect(stopped.in_the_way).toEqual([expect.objectContaining({ key: `orders:${o.id}`, can_go: true })]);
    expect((await w.sql`select count(*) n from products where name like 'Sample %'`)[0]!.n).toBeGreaterThan(50);
    expect(
      await w.sql`select 1 from demo_records where record_id = ${o.id}`,
      "a refused reset leaves my order mine",
    ).toHaveLength(0);
    const gone = await boss("POST", `/demo/batches/${id}/reset`, {
      with: stopped.in_the_way.map((x: { key: string }) => x.key),
    });
    expect(gone).toEqual({ removed: true, in_the_way: [] });
    // My own customer stays, and so does the message that brought the order.
    expect(await w.sql`delete from customers where email = 'real@example.com' returning id`).toHaveLength(1);
    expect(await w.sql`delete from webhook_inbox returning id`).toHaveLength(1);
  });
  it("leaves everything else as it was", async () => {
    expect((await w.sql`select sum(reserved) n from variant_stock`)[0]!.n).toBe(0);
    expect(await tables()).toEqual(before);
    expect((await w.sql`select count(*) n from demo_records`)[0]!.n).toBe(0);
    expect([...w.providers.files.keys()].length).toBe(files);
    // The rule that history cannot be deleted still holds.
    await expect(w.sql`delete from audit_events`).rejects.toThrow(/append-only/);
  });
});
