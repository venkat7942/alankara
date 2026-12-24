import type { Field, Option } from "./ActionForm";
import type { Row } from "@alankara/shared/dto/answers";
type Line = { variant_id: string; quantity: number; unit_cost_minor: number };
export function purchaseOrderFields(
  o: { buyable: Option[]; warehouses: Option[]; currencies: Option[]; variants: Option[] },
  v: Partial<Row<"purchase_orders">> = {},
  lines: Line[] = [],
): Field[] {
  return [
    {
      name: "supplier_id",
      label: "Supplier",
      type: "select",
      options: o.buyable,
      value: v.supplier_id,
      required: true,
    },
    {
      name: "warehouse_id",
      label: "Deliver to",
      type: "select",
      options: o.warehouses,
      value: v.warehouse_id ?? o.warehouses[0]?.value,
      required: true,
    },
    {
      name: "currency",
      label: "Currency",
      type: "select",
      options: o.currencies,
      value: v.currency ?? "INR",
      required: true,
    },
    { name: "advance_bp", label: "Advance, percent", type: "percent", value: v.advance_bp ?? 3000 },
    { name: "expected_ship_date", label: "Ship by", type: "date", value: v.expected_ship_date },
    { name: "payment_terms", label: "Payment terms", value: v.payment_terms },
    { name: "notes", label: "Notes for the supplier", type: "textarea", value: v.notes },
    {
      name: "lines",
      label: "Products",
      type: "rows",
      addable: "Add another product",
      columns: [
        { name: "variant_id", label: "Product", type: "select", options: o.variants, required: true },
        { name: "quantity", label: "Quantity", type: "number", min: 1, required: true },
        { name: "unit_cost_minor", label: "Unit cost", type: "money", required: true },
      ],
      rows: lines.length ? lines.map((l) => ({ values: { ...l } })) : undefined,
    },
  ];
}
