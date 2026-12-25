import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { env } from "@/config/env";
import * as readiness from "@/services/readiness";
import { world, type World } from "../support/setup";
import { shopTools } from "../support/shop";

/** Every business scenario, played through the services, and the readiness checks. */
vi.mock("next/server", () => ({ after: () => undefined }));
let w: World;
const { boss, call } = shopTools(() => w);
type Result = Awaited<ReturnType<typeof readiness.result>>["results"][number];
let results: Result[] = [];
const id = crypto.randomUUID();
beforeAll(async () => {
  w = await world("alankara_readiness");
  Object.assign(env(), { SHOPIFY_SHOP: undefined, BOOKS_EVENTS_URL: undefined, RESEND_API_KEY: undefined });
  await w.sql`update businesses set is_demo = true`;
  await boss("POST", "/readiness/simulations", { id, scenarios: [] });
  let r = await readiness.carryOn(w.boss, id, 20);
  while (r.progress?.status === "running") r = await readiness.carryOn(w.boss, id, 20);
  results = r.results;
}, 240_000);
afterAll(() => w?.stop());

describe("the business simulation", () => {
  it.each(Array.from({ length: 15 }, (_, i) => i + 1))("scenario %i", (n) => {
    const r = results.find((x) => x.check_key === `scenario_${String(n).padStart(2, "0")}`)!,
      e = r.evidence as { checks: { what: string; ok: boolean; expected: string; actual: string }[]; stopped: string };
    expect(e.stopped, r.title).toBe("");
    expect(
      e.checks.filter((c) => !c.ok),
      r.title,
    ).toEqual([]);
    expect(e.checks.length).toBeGreaterThan(2);
    expect(r.outcome).toBe("passed");
  });
  it("sends nothing and can be removed as a whole", async () => {
    expect((await w.sql`select count(*) n from outbox where status <> 'cancelled'`)[0]!.n).toBe(0);
    const { batch_id } = await boss("GET", `/readiness/runs/${id}`);
    expect(await boss("POST", `/demo/batches/${batch_id}/reset`, {})).toEqual({ removed: true, in_the_way: [] });
    for (const t of [
      "orders",
      "products",
      "purchase_orders",
      "inventory_movements",
      "supplier_payments",
      "financial_events",
    ])
      expect((await w.sql`select count(*) n from ${w.sql(t)}`)[0]!.n, t).toBe(0);
    // The proof stays when the records are gone.
    expect((await boss("GET", `/readiness/runs/${id}`)).results).toHaveLength(15);
  });
});
describe("the readiness check", () => {
  it("covers every module and says what it cannot check", async () => {
    const { modules } = await boss("GET", "/readiness"),
      r = await boss("POST", "/readiness/runs", { kind: "all" }),
      by = (k: string) => r.results.find((x: Result) => x.check_key === k);
    expect([...new Set(r.results.map((x: Result) => x.module))].sort()).toEqual([...modules].sort());
    expect(r.results.filter((x: Result) => x.message.startsWith("The check itself stopped"))).toEqual([]);
    expect(by("checkout").outcome).toBe("blocked");
    expect(by("books").outcome).toBe("blocked");
    expect(by("pages").message).toBe("Not published yet: home, navigation, shipping, returns, privacy, terms.");
    expect(by("mobile").outcome).toBe("not_tested");
    expect(by("open_tables").outcome).toBe("passed");
    expect(by("visitor_rights").outcome).toBe("passed");
    expect(by("totals").outcome).toBe("passed");
  });
  it("names the record that fails, once, and forgets it when it is put right", async () => {
    const [p] = await w.sql`insert into products (name) values ('No category bell') returning id`;
    const look = async () =>
      (await boss("POST", "/readiness/runs", { kind: "website" })).results.filter(
        (x: Result) => x.check_key === "no_category",
      );
    for (let again = 0; again < 2; again++)
      expect(await look()).toEqual([
        expect.objectContaining({
          outcome: "failed",
          entity_id: p!.id,
          entity_name: "No category bell",
          fix_path: `/admin/products/${p!.id}`,
        }),
      ]);
    await w.sql`update products set category_id = (select id from categories limit 1)`;
    expect(await look()).toEqual([expect.objectContaining({ outcome: "passed" })]);
  });
  it("names each size of one product by itself", async () => {
    const [p] =
      await w.sql`insert into products (name, category_id) select 'Two sizes', id from categories limit 1 returning id`;
    for (const sku of ["TWO-S", "TWO-M"])
      await w.sql`insert into variants (product_id, sku, title) values (${p!.id}, ${sku}, ${sku})`;
    await w.sql`update products set web_status = 'published', site_mode = 'sell' where id = ${p!.id}`;
    const { results } = await boss("POST", "/readiness/runs", { kind: "website" });
    expect(results.filter((x: Result) => x.check_key === "no_price").map((x: Result) => x.entity_name)).toEqual([
      "TWO-M",
      "TWO-S",
    ]);
  });
  it("is for administrators", async () => {
    const seller = await w.staff("seller@alankara.test", ["sales"]);
    for (const [m, p] of [
      ["GET", "/readiness"],
      ["GET", "/demo"],
      ["POST", "/demo/preview"],
      ["POST", "/readiness/runs"],
    ] as const)
      expect((await call(seller, m, p, m === "POST" ? {} : undefined)).status, p).toBe(403);
  });
});
