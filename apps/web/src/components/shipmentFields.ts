import type { Field } from "./ActionForm";
import type { Row } from "@alankara/shared/dto/answers";
export const shipmentHeader = (v: Partial<Row<"shipments">> = {}): Field[] => [
  { name: "origin", label: "Ships from", value: v.origin, placeholder: "Hyderabad" },
  { name: "origin_country", label: "Country of origin", value: v.origin_country ?? "IN", required: true },
  { name: "carrier", label: "Carrier", value: v.carrier },
  { name: "tracking_number", label: "Tracking number", value: v.tracking_number },
  { name: "airway_bill", label: "Airway bill", value: v.airway_bill },
  { name: "cartons", label: "Cartons", type: "number", min: 0, value: v.cartons ?? 0, required: true },
  { name: "weight_g", label: "Weight in grams", type: "number", min: 0, value: v.weight_g ?? 0, required: true },
  { name: "customs_classification", label: "Customs classification", value: v.customs_classification },
  { name: "expected_at", label: "Expected arrival", type: "date", value: v.expected_at },
];
export const shipmentLines = (rows: { id: string; number: string; description: string; left: number }[]): Field => ({
  name: "lines",
  label: "What is in it",
  type: "rows",
  columns: [{ name: "quantity", label: "Quantity", type: "number", min: 0 }],
  rows: rows.map((r) => ({
    label: `${r.number}: ${r.description}, ${r.left} left to ship`,
    fixed: { po_line_id: r.id },
    values: { quantity: r.left },
  })),
});
