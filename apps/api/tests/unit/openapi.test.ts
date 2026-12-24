import { expect, it } from "vitest";
import { routes } from "@/controllers";
import { openapi } from "@/controllers/openapi";
import { keysMayUse, scopeOf } from "@/middleware/router";

type Operation = { "x-scope"?: string; requestBody?: object; responses: Record<string, object> };
const file = openapi(routes, "/api/v1"),
  find = (r: (typeof routes)[number]) =>
    file.paths[r.path.replace(/:(\w+)/g, "{$1}")]?.[r.method.toLowerCase()] as Operation | undefined;

it("every route a key may use is in the file with its scope, body and answer, and no other route is", () => {
  for (const r of routes) {
    const o = find(r),
      name = `${r.method} ${r.path}`;
    if (!keysMayUse(r)) {
      expect(o, name).toBeUndefined();
      continue;
    }
    expect(o!["x-scope"], name).toBe(scopeOf(r) ?? undefined);
    expect(Boolean(o!.requestBody), name).toBe(Boolean(r.schema));
    if (!r.file) expect(JSON.stringify(o!.responses[r.method === "POST" ? 201 : 200]), name).toContain('"data"');
  }
  expect(Object.keys(file.paths).length).toBeGreaterThan(50);
});
