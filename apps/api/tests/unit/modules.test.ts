import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { MODULES, modulesFor, whereIs } from "../../../web/src/components/modules";

const at = (path: string) => {
  const w = whereIs(MODULES, path, "/admin");
  return w && [w.module.label, w.tab.label, w.page?.label].filter(Boolean).join(" > ");
};
it("every page of the admin belongs to a module, and every link has a page", () => {
  const root = new URL("../../../web/src/app/admin/", import.meta.url),
    pages = readdirSync(root, { recursive: true })
      .map(String)
      .filter((f) => f.endsWith("page.tsx"))
      .map((f) => `/admin/${f.replace(/\/?page\.tsx$/, "")}`.replace(/\/$/, ""));
  expect(pages.filter((p) => !at(p.replace("[stage]", "book")))).toEqual([]);
  const links = MODULES.flatMap((m) => m.tabs.flatMap((t) => [t, ...(t.pages ?? [])]).map((t) => t.href));
  expect(links.filter((l) => !pages.includes(l.replace(/logistics\/.+/, "logistics/[stage]")))).toEqual([]);
});
it("old addresses open the right tab", () => {
  expect(at("/admin")).toBe("Dashboard > Dashboard");
  expect(at("/admin/purchase-orders/new")).toBe("Suppliers > Purchase orders");
  expect(at("/admin/payments")).toBe("Suppliers > Bills and payments > Payments");
  expect(at("/admin/shopify")).toBe("Shopify > Products");
  expect(at("/admin/shopify/setup")).toBe("Shopify > Setup");
  expect(at("/admin/audit")).toBe("Settings > History");
  expect(at("/admin/nothing")).toBeUndefined();
});
it("a person sees only the tabs of their roles", () => {
  const names = (...roles: Parameters<typeof modulesFor>[0][number][]) =>
    Object.fromEntries(modulesFor(roles).map((m) => [m.label, m.tabs.map((t) => t.label)]));
  expect(Object.keys(names("auditor"))).toHaveLength(8);
  const w = names("warehouse");
  expect(w).not.toHaveProperty("Shopify");
  expect(w).not.toHaveProperty("Reports");
  expect(w.Orders).toEqual(["Returns"]);
  expect(w.Suppliers).not.toContain("Bills and payments");
  expect(w.Settings).toEqual(["Business", "Rules", "Warehouses", "Connections", "Assistant"]);
});
