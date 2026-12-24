import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
it("the screens hold no database client and nothing of the API app", () => {
  const { dependencies } = JSON.parse(read("web/package.json"));
  expect(Object.keys(dependencies)).not.toContain("postgres");
  expect(Object.keys(dependencies)).not.toContain("@alankara/api");
  const files = readdirSync(new URL("../../../web/src", import.meta.url), { recursive: true }).map(String);
  const code = files.filter((f) => /\.tsx?$/.test(f));
  expect(code.length).toBeGreaterThan(50);
  for (const f of code)
    expect(read(`web/src/${f}`), f).not.toMatch(/apps\/api|@alankara\/api|DATABASE_URL|SUPABASE_SECRET_KEY/);
});
