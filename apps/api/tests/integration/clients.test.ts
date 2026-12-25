import { afterAll, beforeAll, expect, it } from "vitest";
import { routes } from "@/controllers";
import { handle } from "@/middleware/handler";
import { keysMayUse, scopeOf } from "@/middleware/router";
import * as admin from "@/services/admin";
import * as clients from "@/services/clients";
import { forgotPassword } from "@/services/admin";
import type { Role } from "@alankara/shared/types/actor";
import { world, type World } from "../support/setup";

let w: World;
beforeAll(async () => {
  w = await world("alankara_clients");
});
afterAll(() => w?.stop());
const make = (scopes: string[], roles: Role[] = ["sales"], more: object = {}) =>
  clients.create(w.boss, { name: "ServiceNow", roles, scopes, requests_per_minute: 1000, expires_on: null, ...more });
async function send(key: string, path: string, method = "GET", body?: object) {
  const url = new URL(`http://localhost:3000/api/v1${path}`);
  const r = await handle(
    new Request(url, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    }),
    url.pathname.split("/").slice(3),
  );
  return { status: r.status, headers: r.headers, ...(await r.json()) };
}

it("a key is shown once and only its hash is stored", async () => {
  const { id, key } = await make(["orders:read"]);
  expect(key).toMatch(/^ak_[A-Za-z0-9_-]{43}$/);
  for (const t of ["api_clients", "audit_events"])
    expect(JSON.stringify(await w.sql`select * from ${w.sql(t)}`), t).not.toContain(key);
  expect(JSON.stringify(await clients.list(w.boss))).not.toContain("key_hash");
  await expect(clients.create(await w.staff("s@x.test", ["sales"]), {} as never)).rejects.toMatchObject({
    status: 403,
  });
  expect(id).toBeTruthy();
});
it("a client can never be an administrator, now or later", async () => {
  await expect(make(["orders:read"], ["admin"])).rejects.toThrow("never be an administrator");
  const { id } = await make(["orders:read"]);
  const [c] = await w.sql`select user_id from api_clients where id = ${id}`;
  await expect(admin.changeStaff(w.boss, c!.user_id, { roles: ["admin"], active: true })).rejects.toMatchObject({
    status: 404,
  });
});
it("the hidden user gets no password link and is not in the list of people", async () => {
  const [p] = await w.sql`select email from profiles where email like '%@api.invalid' limit 1`;
  await forgotPassword(p!.email);
  expect(await w.sql`select 1 from outbox where payload ->> 'to' = ${p!.email}`).toHaveLength(0);
  const { get } = await import("../support/api");
  const people = (await get(w.boss, "/settings")).data.people;
  expect(people.some((x: { email: string }) => x.email.endsWith("@api.invalid"))).toBe(false);
});
it("scopes and roles both decide", async () => {
  const { key } = await make(["orders:read", "supplier-bills:read"], ["warehouse"]);
  const list = await send(key, "/orders");
  expect(list.status).toBe(200);
  expect(await send(key, "/products")).toMatchObject({ status: 403, error: { code: "scope" } });
  const step = await send(key, `/orders/${crypto.randomUUID()}/status`, "POST", { status: "picking" });
  expect(step).toMatchObject({ status: 403, error: { code: "scope" } });
  const s = await w.supplier("bill@supplier.test");
  const p = await w.product(s, "K-1");
  const { po } = await w.delivered(s, [{ variant_id: p.id, quantity: 10, unit_cost_minor: 100 }]);
  const [line] = await w.sql`select id from po_lines where purchase_order_id = ${po.id}`;
  await w.bills.submit(s, {
    purchase_order_id: po.id,
    supplier_invoice_number: "1",
    invoice_date: "2026-01-01",
    due_date: null,
    other_charges_minor: 0,
    note: "",
    lines: [{ po_line_id: line!.id, quantity: 1, unit_cost_minor: 100 }],
  });
  expect((await send(key, "/supplier-bills")).data.rows).toEqual([]);
  const finance = await make(["supplier-bills:read"], ["finance"]);
  expect((await send(finance.key, "/supplier-bills")).data.rows).toHaveLength(1);
});
it("money, people and settings refuse every key", async () => {
  const { key } = await make([...new Set(routes.map((r) => scopeOf(r) ?? "x:read"))], ["finance", "sales"]);
  const closed = routes.filter((r) => r.access !== "public" && !keysMayUse(r));
  for (const must of [
    "POST /orders/:id/refunds",
    "POST /supplier-payments",
    "POST /quick-purchases",
    "POST /supplier-credits/:id/returned",
    "POST /supplier-disputes/:id/answer",
    "PUT /purchase-orders/:id/payment-terms",
    "POST /supplier-bills/:id/approve",
    "POST /parcels/:id/label",
    "POST /suppliers/invitations",
    "POST /suppliers/:id/invitations",
    "POST /suppliers/:id/status",
    "PUT /variants/:id/price",
    "POST /requisitions/:id/decision",
    "POST /shipments/:id/costs",
    "DELETE /shipment-costs/:id",
    "POST /shipments/:id/landed-cost",
    "POST /staff",
    "POST /api-clients",
    "GET /audit-events",
    "PUT /settings/business",
    "GET /supplier/home",
  ])
    expect(closed.map((r) => `${r.method} ${r.path}`)).toContain(must);
  for (const r of closed) {
    const answer = await send(key, r.path.replace(/:\w+/g, crypto.randomUUID()), r.method, r.schema ? {} : undefined);
    expect(answer, `${r.method} ${r.path}`).toMatchObject({ status: 403, error: { code: "people_only" } });
  }
});
it("a replaced, expired, disabled or wrong key stops at the next request", async () => {
  const { id, key } = await make(["orders:read"]);
  expect((await send(key, "/orders")).status).toBe(200);
  const next = await clients.replaceKey(w.boss, id);
  expect((await send(key, "/orders")).status).toBe(401);
  expect((await send(next.key, "/orders")).status).toBe(200);
  await w.sql`update api_clients set expires_at = now() - interval '1 second' where id = ${id}`;
  expect((await send(next.key, "/orders")).status).toBe(401);
  await expect(clients.replaceKey(w.boss, id)).rejects.toThrow("has expired");
  await w.sql`update api_clients set expires_at = null where id = ${id}`;
  await clients.disable(w.boss, id);
  expect((await send(next.key, "/orders")).status).toBe(401);
  for (const wrong of ["", "ak_x", "eyJhbGciOiJIUzI1NiJ9.e30.x"])
    expect((await send(wrong, "/orders")).status, wrong).toBe(401);
});
it("a key with an end date works through that day in the business time zone", async () => {
  const { id } = await make(["orders:read"], ["sales"], { expires_on: "2030-06-01" });
  const [c] = await w.sql`select expires_at from api_clients where id = ${id}`;
  expect(c!.expires_at.toISOString()).toBe("2030-06-02T06:59:59.000Z");
});
it("requests over the limit are refused, also when all are sent at once", async () => {
  // Wait out the last seconds of a minute, so that every request counts in the same one.
  const second = new Date().getSeconds();
  if (second > 50) await new Promise((r) => setTimeout(r, (61 - second) * 1000));
  const { key } = await make(["orders:read"], ["sales"], { requests_per_minute: 20 });
  const all = await Promise.all(Array.from({ length: 21 }, () => send(key, "/orders")));
  expect(all.filter((r) => r.status === 200)).toHaveLength(20);
  const refused = all.find((r) => r.status === 429)!;
  expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(0);
});
it("a change made with a key names the client in the audit history", async () => {
  const { key } = await make(["products:write", "me:read"], ["sales"]);
  const r = await send(key, "/products", "POST", { name: "Brass lamp", origin_country: "IN" });
  expect(r.status, JSON.stringify(r)).toBe(201);
  const [a] = await w.sql`select actor_label from audit_events where entity_id = ${r.data.product_id ?? r.data.id}`;
  expect(a!.actor_label).toBe("ServiceNow (API)");
  expect((await send(key, "/me")).data.label).toBe("ServiceNow (API)");
});
