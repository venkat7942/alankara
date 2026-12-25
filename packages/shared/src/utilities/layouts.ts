/** What a form, a list or a record's related lists hold before anybody changes them. `locked` parts cannot be hidden. */
export const ENTITIES = ["product", "supplier", "purchase_order", "shipment"] as const;
export type Entity = (typeof ENTITIES)[number];
export const LAYOUTS = ["form", "list", "related"] as const;
export type LayoutKind = (typeof LAYOUTS)[number];
type Part = { key: string; label: string; locked?: boolean };
export const BUILT_IN: Record<Entity, Record<LayoutKind, Part[]>> = {
  product: {
    form: [
      { key: "Options", label: "Options" },
      { key: "Material", label: "Material" },
      { key: "Style", label: "Style" },
      { key: "Size and weight", label: "Size and weight" },
      { key: "Handling", label: "Handling" },
    ],
    list: [
      { key: "photo", label: "Photo" },
      { key: "name", label: "Product", locked: true },
      { key: "category", label: "Category" },
      { key: "website", label: "Website", locked: true },
      { key: "on_hand", label: "On hand" },
      { key: "available", label: "Free", locked: true },
      { key: "price", label: "Price", locked: true },
      { key: "compliance", label: "Import check" },
    ],
    related: [
      { key: "variants", label: "Variants", locked: true },
      { key: "suppliers", label: "Suppliers" },
      { key: "purchase_orders", label: "Purchase orders" },
      { key: "batches", label: "Batches" },
      { key: "movements", label: "Stock movements" },
      { key: "prices", label: "Price history" },
      { key: "orders", label: "Customer orders" },
      { key: "documents", label: "Documents" },
      { key: "history", label: "History", locked: true },
    ],
  },
  supplier: {
    form: [{ key: "Details", label: "Details" }],
    list: [
      { key: "name", label: "Business", locked: true },
      { key: "place", label: "Place" },
      { key: "status", label: "Status", locked: true },
      { key: "contact", label: "Contact" },
      { key: "orders", label: "Orders" },
      { key: "added", label: "Added" },
    ],
    related: [
      { key: "products", label: "Products" },
      { key: "purchase_orders", label: "Purchase orders", locked: true },
      { key: "bills", label: "Bills", locked: true },
      { key: "payments", label: "Payments", locked: true },
      { key: "disputes", label: "Disputes" },
      { key: "documents", label: "Documents" },
      { key: "notes", label: "Notes" },
      { key: "history", label: "History", locked: true },
    ],
  },
  purchase_order: {
    form: [{ key: "Details", label: "Details" }],
    list: [
      { key: "number", label: "Order", locked: true },
      { key: "supplier", label: "Supplier" },
      { key: "status", label: "Status", locked: true },
      { key: "units", label: "Units" },
      { key: "accepted", label: "Accepted" },
      { key: "total", label: "Total", locked: true },
      { key: "expected", label: "Ready by" },
    ],
    related: [
      { key: "schedule", label: "Payment schedule" },
      { key: "shipments", label: "Shipments" },
      { key: "bills", label: "Bills", locked: true },
      { key: "payments", label: "Payments", locked: true },
      { key: "disputes", label: "Disputes" },
      { key: "documents", label: "Documents" },
      { key: "progress", label: "Progress" },
      { key: "history", label: "History", locked: true },
    ],
  },
  shipment: {
    form: [{ key: "Details", label: "Details" }],
    list: [
      { key: "number", label: "Shipment", locked: true },
      { key: "supplier", label: "Supplier" },
      { key: "status", label: "Status", locked: true },
      { key: "units", label: "Units" },
      { key: "carrier", label: "Carrier" },
      { key: "expected", label: "Expected" },
    ],
    related: [
      { key: "lines", label: "Products", locked: true },
      { key: "receipts", label: "Receipts" },
      { key: "costs", label: "Costs", locked: true },
      { key: "packages", label: "Cartons" },
      { key: "disputes", label: "Disputes" },
      { key: "documents", label: "Documents" },
      { key: "history", label: "History", locked: true },
    ],
  },
};
export type LayoutItem = { key: string; hidden: boolean };
/** The saved order first, then anything added since. A locked part is always shown. */
export function arrange(parts: Part[], saved: LayoutItem[] | undefined): (Part & { hidden: boolean })[] {
  const byKey = new Map(parts.map((p) => [p.key, p])),
    known = (saved ?? []).filter((i) => byKey.has(i.key));
  return [
    ...known.map((i) => ({ ...byKey.get(i.key)!, hidden: i.hidden && !byKey.get(i.key)!.locked })),
    ...parts.filter((p) => !known.some((i) => i.key === p.key)).map((p) => ({ ...p, hidden: false })),
  ];
}
