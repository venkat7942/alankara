import Shell from "@/components/Shell";
import { staffPage } from "@/client/session";
import type { Role } from "@alankara/shared/types/actor";
const NAV: [string, string, Role[] | null][] = [
  ["/admin", "Home", null],
  ["/admin/suppliers", "Suppliers", null],
  ["/admin/proposals", "Product proposals", ["procurement"]],
  ["/admin/sourcing", "Sourcing", ["procurement", "warehouse", "sales"]],
  ["/admin/purchase-orders", "Purchase orders", null],
  ["/admin/bills", "Supplier bills", ["procurement", "finance"]],
  ["/admin/payments", "Supplier payments", ["procurement", "finance"]],
  ["/admin/shipments", "Inbound shipments", null],
  ["/admin/products", "Products", null],
  ["/admin/inventory", "Inventory", null],
  ["/admin/pricing", "Pricing", ["sales", "finance"]],
  ["/admin/shopify", "Shopify", ["sales", "finance"]],
  ["/admin/orders", "Orders", ["sales", "fulfillment", "finance"]],
  ["/admin/customers", "Customers", ["sales", "fulfillment", "finance"]],
  ["/admin/returns", "Returns and refunds", ["sales", "fulfillment", "finance", "warehouse", "procurement"]],
  ["/admin/books", "Books sync", ["finance"]],
  ["/admin/reports", "Reports", ["sales", "finance"]],
  ["/admin/audit", "Audit history", []],
  ["/admin/api-clients", "API clients", []],
  ["/admin/settings", "Settings", null],
];
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await staffPage(),
    all = actor.roles.includes("admin") || actor.roles.includes("auditor");
  return (
    <Shell
      home="/admin"
      brand="Alankara"
      who={actor.label}
      links={NAV.filter(([, , r]) => all || !r || r.some((x) => actor.roles.includes(x))).map(([h, l]) => [h, l])}
    >
      {children}
    </Shell>
  );
}
