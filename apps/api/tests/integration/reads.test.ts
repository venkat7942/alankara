import { afterAll, beforeAll, expect, it } from "vitest";
import { get } from "../support/api";
import { world, type World } from "../support/setup";

let w: World;
beforeAll(async () => {
  w = await world("alankara_reads");
});
afterAll(() => w?.stop());

it("pages never repeat or skip a record, even when all were made at the same moment", async () => {
  await w.sql`insert into suppliers (name, contact_name, email, status, created_at) select 'Same', 'x', 's' || n || '@x.test', 'invited', '2026-01-01' from generate_series(1, 120) n`;
  const pages = [1, 2, 3].map((n) => get(w.boss, `/suppliers?page=${n}`));
  const seen = (await Promise.all(pages)).flatMap((p) => p.data.rows.map((r: { id: string }) => r.id));
  expect(new Set(seen).size).toBe(120);
  expect(seen.length).toBe(120);
  expect((await pages[2]!).data.more).toBe(false);
});
it("a role gets no money figure it may not see", async () => {
  const f = async (role: "warehouse" | "finance") =>
    (await get(await w.staff(`${role}@alankara.test`, [role]), "/dashboard")).data.figures;
  expect(await f("warehouse")).not.toHaveProperty("contribution");
  expect(await f("finance")).toHaveProperty("contribution");
});
it("a wrong filter or a wrong ID is explained", async () => {
  expect((await get(w.boss, "/dashboard?from=yesterday")).status).toBe(422);
  expect((await get(w.boss, "/dashboard?supplier=1")).status).toBe(422);
  expect((await get(w.boss, "/orders/1")).status).toBe(404);
  expect((await get(w.boss, `/orders/${crypto.randomUUID()}`)).status).toBe(404);
});
