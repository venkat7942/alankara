import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { routes } from "@/controllers";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as admin from "@/services/admin";
import * as bills from "@/services/bills";
import { requireRole } from "@/services/common";
import * as costing from "@/services/costing";
import * as inventory from "@/services/inventory";
import * as orders from "@/services/orders";
import * as po from "@/services/purchase-orders";
import * as proposals from "@/services/proposals";
import * as shipments from "@/services/shipments";
import * as sourcing from "@/services/sourcing";
import * as suppliers from "@/services/suppliers";
import type { Actor } from "@alankara/shared/types/actor";
import type { Tables } from "@/types/database";
import * as v from "@/validators/suppliers";
import { get, ids } from "../support/api";
import { world, type World } from "../support/setup";

let w: World, a: Actor, b: Actor;
beforeAll(async () => {
  w = await world("alankara_access");
  a = await w.supplier("a@supplier.test", "Supplier A");
  b = await w.supplier("b@supplier.test", "Supplier B");
  const p = await w.product(a, "A-1");
  const { po: order, shipment } = await w.delivered(a, [{ variant_id: p.id, quantity: 10, unit_cost_minor: 35000 }]);
  await suppliers.addNote(w.boss, a.supplierId!, "pays attention to quality");
  await costing.setPrice(w.boss, p.id, { price_minor: 1999, reason: "" });
  const request = await sourcing.createRequest(
    w.boss,
    v.sourcingRequest.parse({ title: "Lamps", quantity: 50, supplier_ids: [a.supplierId, b.supplierId] }),
  );
  for (const [s, unit] of [
    [a, 50000],
    [b, 45000],
  ] as const)
    await sourcing.quote(s, request.id, v.quotation.parse({ unit_cost_minor: unit, lead_time_days: 10 }));
  await w.sql`insert into customers (email, name) values ('c@x.test', 'C')`;
  await w.sql`insert into documents (owner_type, owner_id, supplier_id, kind, filename, mime, size_bytes, path, uploaded, supplier_visible) values ('supplier', ${a.supplierId}, ${a.supplierId}, 'other', 'gst.pdf', 'application/pdf', 1, 'supplier/a/gst.pdf', true, true)`;
  Object.assign(w, { order, shipment, request });
});
afterAll(() => w?.stop());
const visible = (actor: Actor, table: keyof Tables) => read(actor, (tx) => base.list(tx, table)).then((r) => r.length);

describe("supplier isolation, enforced by the database", () => {
  const own: (keyof Tables)[] = [
    "proposals",
    "purchase_orders",
    "po_lines",
    "shipments",
    "shipment_lines",
    "documents",
  ];
  it("each supplier sees only its own rows", async () => {
    for (const t of own) {
      expect(await visible(a, t), t).toBeGreaterThan(0);
      expect(await visible(b, t), t).toBe(0);
    }
    expect((await read(b, (tx) => base.list(tx, "suppliers"))).map((s) => s.name)).toEqual(["Supplier B"]);
  });
  it("a supplier cannot see a rival's quote on the same request", async () => {
    expect(await visible(b, "sourcing_requests")).toBe(1);
    expect((await read(b, (tx) => base.list(tx, "quotations"))).map((q) => q.unit_cost_minor)).toEqual([45000]);
  });
  it("prices, margins, customers, notes, costs and history are invisible to suppliers", async () => {
    for (const t of [
      "products",
      "variants",
      "price_history",
      "supplier_products",
      "customers",
      "orders",
      "order_lines",
      "supplier_notes",
      "landed_cost_runs",
      "landed_cost_lines",
      "lots",
      "variant_stock",
      "inventory_movements",
      "financial_events",
      "webhook_inbox",
      "integration_mappings",
      "audit_events",
      "status_history",
      "businesses",
      "warehouses",
      "shipment_compliance",
      "staff_roles",
      "receipt_lines",
    ] as const)
      expect(await visible(a, t), t).toBe(0);
  });
  it("a draft order stays hidden until it is sent", async () => {
    const [variant] = await w.sql`select id from variants limit 1`;
    await po.create(w.boss, {
      supplier_id: a.supplierId!,
      warehouse_id: w.warehouse.id,
      currency: "INR",
      advance_bp: 0,
      expected_ship_date: null,
      payment_terms: "",
      notes: "",
      requisition_ids: [],
      incoterm: "",
      tax_cost_minor: 0,
      tax_recoverable_minor: 0,
      lines: [{ variant_id: variant!.id, quantity: 1, unit_cost_minor: 1 }],
    });
    expect(await visible(a, "purchase_orders")).toBe(1);
  });
  it("services refuse actions on another supplier's records", async () => {
    const [p] = await w.sql`select id from proposals limit 1`,
      [o] = await w.sql`select id from purchase_orders where status <> 'draft'`,
      [s] = await w.sql`select id from shipments`,
      [l] = await w.sql`select id from po_lines limit 1`;
    for (const attempt of [
      () => proposals.move(b, p!.id, "withdrawn"),
      () => proposals.negotiate(b, p!.id, { body: "x", offered_moq: null, offered_unit_cost_minor: 1 }),
      () => po.supplierMove(b, o!.id, "accepted", ""),
      () => shipments.move(b, s!.id, "cancelled", ""),
      () => shipments.edit(b, s!.id, { carrier: "x" }),
      () =>
        admin.startUpload(b, {
          owner_type: "shipment",
          owner_id: s!.id,
          kind: "other",
          filename: "x.pdf",
          mime: "application/pdf",
          size_bytes: 1,
        }),
      () =>
        bills.submit(b, {
          purchase_order_id: o!.id,
          supplier_invoice_number: "1",
          invoice_date: "2026-01-01",
          due_date: null,
          other_charges_minor: 0,
          note: "",
          lines: [{ po_line_id: l!.id, quantity: 1, unit_cost_minor: 1 }],
        }),
    ])
      await expect(attempt()).rejects.toMatchObject({ status: 404 });
    const [d] = await w.sql`select id from documents where kind = 'other'`;
    await expect(admin.openDocument(b, d!.id)).rejects.toMatchObject({ status: 404 });
  });
  it("suppliers cannot reach staff services", async () => {
    for (const f of [
      () => admin.saveRate(a, { currency: "INR", rate_date: "2026-01-02", usd_per_unit: "1" }),
      () => bills.recordPayment(a, {} as never),
      () => costing.setPrice(a, "x", { price_minor: 1, reason: "" }),
      () => proposals.decide(a, "x", { approve: true, note: "", sku: "X" }),
      () => admin.inviteStaff(a, { email: "x@y.z", full_name: "x", roles: ["admin"] }),
    ])
      await expect((async () => f())()).rejects.toMatchObject({ status: 403 });
  });
});
describe("reads through the API", () => {
  /** Real IDs for each kind of record, all owned by supplier A. */
  const mine = () =>
    ids(w, {
      products: "proposals",
      requests: "sourcing_requests",
      "purchase-orders": "purchase_orders",
      shipments: "shipments",
    });
  it("a supplier never gets another supplier's record, whichever address it asks", async () => {
    const own = await mine();
    for (const [name, id] of Object.entries(own)) {
      expect((await get(a, `/supplier/${name}/${id}`)).status, name).toBe(200);
      if (name !== "requests") expect((await get(b, `/supplier/${name}/${id}`)).status, name).toBe(404);
    }
    const asked = (await get(b, `/supplier/requests/${own.requests}`)).data;
    expect(asked.quote.unit_cost_minor).toBe(45000);
    for (const name of ["products", "purchase-orders", "shipments", "bills", "payments"])
      expect((await get(b, `/supplier/${name}`)).data.rows, name).toEqual([]);
  });
  it("no supplier answer holds a staff field, at any depth", async () => {
    const own = await mine(),
      secret =
        /"(fx_rate|fx_date|created_by|approved_by|price_minor|margin\w*|landed\w*|customer\w*|compliance\w*|path|base_minor|usd)":/;
    const paths = ["home", "profile", "products", "requests", "purchase-orders", "shipments", "bills", "payments"];
    for (const path of [...paths, ...Object.entries(own).map((x) => x.join("/"))]) {
      const r = await get(a, `/supplier/${path}`);
      expect(r.status, path).toBe(200);
      expect(JSON.stringify(r.data), path).not.toMatch(secret);
    }
  });
  it("suppliers are refused every staff read, staff every supplier read, and visitors both", async () => {
    const reads = routes.filter(
      (r) => r.method === "GET" && !r.file && r.access !== "public" && r.access !== "signed_in",
    );
    expect(reads.length).toBeGreaterThan(45);
    for (const r of reads) {
      const path = r.path.replace(/:\w+/g, crypto.randomUUID());
      expect((await get(null, path)).status, path).toBe(401);
      expect((await get(r.access === "supplier" ? w.boss : a, path)).status, path).toBe(403);
    }
  });
});
describe("staff roles", () => {
  it("a role sees only its part of the business", async () => {
    const warehouse = await w.staff("wh@alankara.test", ["warehouse"]),
      sales = await w.staff("sales@alankara.test", ["sales"]),
      auditor = await w.staff("audit@alankara.test", ["auditor"]);
    expect(await visible(warehouse, "customers")).toBe(0);
    expect(await visible(warehouse, "price_history")).toBe(0);
    expect(await visible(warehouse, "variant_stock")).toBeGreaterThanOrEqual(0);
    expect(await visible(sales, "customers")).toBe(1);
    expect(await visible(sales, "supplier_notes")).toBe(0);
    expect(await visible(auditor, "audit_events")).toBeGreaterThan(5);
    expect(await visible(sales, "audit_events")).toBe(0);
    for (const f of [
      () => inventory.transfer(sales, {} as never),
      () => orders.ship(sales, "x", {} as never),
      () => po.create(sales, {} as never),
    ])
      await expect((async () => f())()).rejects.toMatchObject({ status: 403 });
    expect(() => requireRole(auditor, "sales", "finance", "procurement", "warehouse", "fulfillment")).toThrow();
  });
  it("a deactivated person loses access at once", async () => {
    const x = await w.staff("gone@alankara.test", ["sales"]);
    expect(await visible(x, "customers")).toBe(1);
    await admin.changeStaff(w.boss, x.userId!, { roles: ["sales"], active: false });
    expect(await visible(x, "customers")).toBe(0);
    expect(await admin.loadActor(x.userId!, "")).toBeNull();
  });
  it("the last administrator cannot be removed", async () => {
    await expect(admin.changeStaff(w.boss, w.boss.userId!, { roles: ["sales"], active: true })).rejects.toThrow(
      "at least one",
    );
  });
});
describe("nobody writes to the database directly", () => {
  it("signed-in people and visitors have no write rights and visitors no read rights", async () => {
    const tables = (await w.sql`select tablename from pg_tables where schemaname = 'public'`).map(
      (t) => t.tablename as string,
    );
    for (const t of tables) {
      const [r] =
        await w.sql`select has_table_privilege('authenticated', ${`public.${t}`}, 'insert,update,delete') as w, has_table_privilege('anon', ${`public.${t}`}, 'select,insert,update,delete') as a, (select relrowsecurity from pg_class where oid = ${`public.${t}`}::regclass) as rls`;
      expect(r, t).toEqual({ w: false, a: false, rls: true });
    }
    const [f] =
      await w.sql`select has_function_privilege('authenticated', 'app.next_number(text)', 'execute') as n, has_column_privilege('authenticated', 'public.supplier_invitations', 'token_hash', 'select') as t, has_column_privilege('authenticated', 'public.outbox', 'payload', 'select') as o`;
    expect(f).toEqual({ n: false, t: false, o: false });
  });
  it("an invitation works once and dies when replaced", async () => {
    const first = await suppliers.invite(w.boss, { name: "C", email: "c@supplier.test", contact_name: "" }),
      second = await suppliers.reinvite(w.boss, first.supplier_id);
    const token = (x: { invitation_link: string }) => new URL(x.invitation_link).searchParams.get("token")!;
    const profile = v.supplierProfile.parse({ name: "C", contact_name: "C", phone: "12345" });
    await expect(suppliers.register({ token: token(first), password: "long-password-1", ...profile })).rejects.toThrow(
      "no longer valid",
    );
    await suppliers.register({ token: token(second), password: "long-password-1", ...profile });
    await expect(suppliers.register({ token: token(second), password: "long-password-1", ...profile })).rejects.toThrow(
      "no longer valid",
    );
  });
});
it("every API route that is not public or for suppliers names who may use it", () => {
  const open = routes.filter((r) => r.access === "public").map((r) => `${r.method} ${r.path}`);
  expect(open).toEqual([
    "POST /suppliers/invitations/check",
    "POST /suppliers/register",
    "GET /health",
    "POST /password-resets",
    "POST /webhooks/shopify",
    "GET /jobs/frequent",
    "GET /jobs/daily",
    "GET /site/shop",
    "GET /site/home",
    "GET /site/catalog",
    "GET /site/products/:slug",
    "GET /site/cards",
    "GET /site/pages/:key",
    "GET /site/sitemap",
    "POST /site/cart",
    "POST /site/checkouts",
    "GET /site/checkouts/:id",
    "POST /site/checkouts/:id/practice-payment",
    "POST /site/checkouts/:id/order-link",
    "POST /site/orders/find",
    "GET /site/orders/:token",
    "POST /site/orders/:token/cancel",
    "POST /site/orders/:token/returns",
    "POST /webhooks/practice",
    "POST /site/assistant",
  ]);
  expect(new Set(routes.map((r) => `${r.method} ${r.path}`)).size).toBe(routes.length);
});
