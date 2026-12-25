import type { Role } from "@alankara/shared/types/actor";

/** `roles`: who sees it, next to administrators and auditors. Nothing means every member of staff. */
export type Tab = { href: string; label: string; roles?: Role[]; pages?: Tab[] };
export type Module = { label: string; icon: string; tabs: Tab[] };

const BUYING: Role[] = ["procurement", "finance"],
  SELLING: Role[] = ["sales", "fulfillment", "finance"],
  MONEY: Role[] = ["sales", "finance"],
  NOBODY_ELSE: Role[] = [];
/** The whole admin: one place decides the menu, the tabs and which of them is open. */
export const MODULES: Module[] = [
  { label: "Dashboard", icon: "dashboard", tabs: [{ href: "/admin", label: "Dashboard" }] },
  {
    label: "Orders",
    icon: "orders",
    tabs: [
      { href: "/admin/orders", label: "Orders", roles: SELLING },
      { href: "/admin/returns", label: "Returns", roles: [...SELLING, "warehouse", "procurement"] },
      { href: "/admin/customers", label: "Customers", roles: SELLING },
    ],
  },
  {
    label: "Suppliers",
    icon: "suppliers",
    tabs: [
      { href: "/admin/suppliers", label: "Suppliers" },
      {
        href: "/admin/sourcing",
        label: "Ideas and quotes",
        pages: [
          { href: "/admin/sourcing", label: "Quotes", roles: ["procurement", "warehouse", "sales"] },
          { href: "/admin/proposals", label: "Supplier proposals", roles: ["procurement"] },
        ],
      },
      { href: "/admin/purchase-orders", label: "Purchase orders" },
      { href: "/admin/shipments", label: "Inbound" },
      {
        href: "/admin/bills",
        label: "Bills and payments",
        pages: [
          { href: "/admin/bills", label: "Bills", roles: BUYING },
          { href: "/admin/payments", label: "Payments", roles: BUYING },
        ],
      },
    ],
  },
  {
    label: "Inventory",
    icon: "inventory",
    tabs: [
      {
        href: "/admin/products",
        label: "Catalog",
        pages: [
          { href: "/admin/products", label: "Products" },
          { href: "/admin/categories", label: "Categories" },
          { href: "/admin/collections", label: "Collections" },
        ],
      },
      { href: "/admin/inventory", label: "Stock" },
      { href: "/admin/pricing", label: "Pricing", roles: MONEY },
      { href: "/admin/website", label: "Website", roles: ["sales"] },
    ],
  },
  {
    label: "Logistics",
    icon: "logistics",
    tabs: [
      { href: "/admin/logistics/book", label: "Book", roles: SELLING },
      { href: "/admin/logistics/dispatch", label: "Dispatch", roles: SELLING },
      { href: "/admin/logistics/track", label: "Track", roles: SELLING },
      { href: "/admin/logistics/delivered", label: "Delivered", roles: SELLING },
    ],
  },
  {
    label: "Shopify",
    icon: "shopify",
    tabs: [
      { href: "/admin/shopify", label: "Products", roles: MONEY },
      { href: "/admin/shopify/messages", label: "Messages", roles: MONEY },
      { href: "/admin/shopify/setup", label: "Setup", roles: MONEY },
    ],
  },
  {
    label: "Reports",
    icon: "reports",
    tabs: [
      { href: "/admin/reports", label: "Reports", roles: MONEY },
      { href: "/admin/reports/readiness", label: "Business readiness", roles: NOBODY_ELSE },
    ],
  },
  {
    label: "Settings",
    icon: "settings",
    tabs: [
      { href: "/admin/settings", label: "Business" },
      { href: "/admin/settings/rules", label: "Rules" },
      {
        href: "/admin/settings/fields",
        label: "Configurations",
        pages: [
          { href: "/admin/settings/fields", label: "Fields", roles: NOBODY_ELSE },
          { href: "/admin/settings/layouts", label: "Forms and lists", roles: NOBODY_ELSE },
          { href: "/admin/settings/statuses", label: "Status words", roles: NOBODY_ELSE },
        ],
      },
      { href: "/admin/settings/warehouses", label: "Warehouses" },
      { href: "/admin/settings/connections", label: "Connections" },
      { href: "/admin/settings/assistant", label: "Assistant" },
      { href: "/admin/settings/demo", label: "Demo data", roles: NOBODY_ELSE },
      {
        href: "/admin/api-clients",
        label: "API clients",
        pages: [
          { href: "/admin/api-clients", label: "Clients", roles: NOBODY_ELSE },
          { href: "/admin/api-docs", label: "API reference", roles: NOBODY_ELSE },
        ],
      },
      { href: "/admin/books", label: "Books sync", roles: ["finance"] },
      { href: "/admin/audit", label: "History", roles: NOBODY_ELSE },
    ],
  },
];

/** The menu for one person. A tab or module with nothing left in it is not shown. */
export function modulesFor(roles: readonly Role[]): Module[] {
  const all = roles.includes("admin") || roles.includes("auditor"),
    may = (t: Tab) => all || !t.roles || t.roles.some((r) => roles.includes(r));
  return MODULES.map((m) => ({
    ...m,
    tabs: m.tabs.flatMap((t) => {
      if (!t.pages) return may(t) ? [t] : [];
      const pages = t.pages.filter(may);
      return pages[0] ? [{ ...t, href: pages[0].href, pages }] : [];
    }),
  })).filter((m) => m.tabs.length);
}
/** Where an address belongs: the longest link that it starts with. The home page only matches itself. */
export function whereIs(modules: Module[], path: string, home: string) {
  const fits = (href: string) => path === href || (href !== home && path.startsWith(`${href}/`));
  let best: { module: Module; tab: Tab; page?: Tab } | undefined,
    length = 0;
  for (const part of modules)
    for (const tab of part.tabs)
      for (const page of tab.pages ?? [tab])
        if (fits(page.href) && page.href.length > length) {
          best = { module: part, tab, page: tab.pages && page };
          length = page.href.length;
        }
  return best;
}
