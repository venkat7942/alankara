import type { Field } from "./ActionForm";
import type { Row } from "@alankara/shared/dto/answers";
export const productFields = (v: Partial<Row<"products">> = {}): Field[] => [
  { name: "name", label: "Name", value: v.name, required: true },
  { name: "category", label: "Category", value: v.category },
  { name: "brand", label: "Brand", value: v.brand },
  { name: "origin_country", label: "Country of origin", value: v.origin_country ?? "IN", required: true },
  { name: "hs_code", label: "Customs code (HS)", value: v.hs_code },
  {
    name: "status",
    label: "Status",
    type: "select",
    value: v.status ?? "draft",
    options: [
      { value: "draft", label: "Draft" },
      { value: "active", label: "Active" },
      { value: "archived", label: "Archived" },
    ],
    required: true,
  },
  {
    name: "compliance_status",
    label: "Import compliance",
    type: "select",
    value: v.compliance_status ?? "pending",
    options: [
      { value: "pending", label: "Not checked" },
      { value: "cleared", label: "Cleared" },
      { value: "blocked", label: "Blocked" },
    ],
    required: true,
  },
  { name: "compliance_notes", label: "What was checked", value: v.compliance_notes },
  { name: "description", label: "Description", type: "textarea", value: v.description },
];
export const variantFields = (v: Partial<Row<"variants">> = {}): Field[] => [
  { name: "sku", label: "SKU", value: v.sku, required: true },
  { name: "title", label: "Variant name", value: v.title, required: true, placeholder: "Large" },
  { name: "barcode", label: "Barcode", value: v.barcode },
  {
    name: "attributes",
    label: "Options",
    type: "attributes",
    value: v.attributes as never,
    placeholder: "Size: Large, Language: Telugu",
  },
  { name: "weight_g", label: "Weight in grams", type: "number", min: 0, value: v.weight_g ?? 0, required: true },
  {
    name: "reorder_level",
    label: "Warn when free stock is at",
    type: "number",
    min: 0,
    value: v.reorder_level ?? 5,
    required: true,
  },
  {
    name: "reorder_quantity",
    label: "Reorder quantity",
    type: "number",
    min: 1,
    value: v.reorder_quantity ?? 20,
    required: true,
  },
  { name: "active", label: "For sale", type: "checkbox", value: v.active ?? true },
];
