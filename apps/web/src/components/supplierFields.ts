import type { Field } from "./ActionForm";
import type { Row } from "@alankara/shared/dto/answers";
import { addressFields } from "./ui";
export const profileFields = (v: Partial<Row<"suppliers">> = {}): Field[] => [
  { name: "name", label: "Business name", value: v.name, required: true },
  { name: "legal_name", label: "Legal name", value: v.legal_name },
  { name: "contact_name", label: "Contact person", value: v.contact_name, required: true },
  { name: "phone", label: "Phone", value: v.phone, required: true },
  ...addressFields(v.address),
  { name: "country", label: "Business country code", value: v.country ?? "IN", required: true },
  { name: "tax_registration", label: "GST or tax registration", value: v.tax_registration },
  {
    name: "default_currency",
    label: "Currency you quote in",
    type: "select",
    options: [
      { value: "INR", label: "Indian rupee" },
      { value: "USD", label: "US dollar" },
    ],
    value: v.default_currency ?? "INR",
    required: true,
  },
  {
    name: "payment_terms",
    label: "Your payment terms",
    value: v.payment_terms,
    placeholder: "30% advance, rest after delivery",
  },
];
export const proposalFields = (v: Partial<Row<"proposals">> = {}): Field[] => [
  { name: "name", label: "Product name", value: v.name, required: true },
  { name: "category", label: "Category", value: v.category, placeholder: "Handicrafts" },
  {
    name: "currency",
    label: "Currency",
    type: "select",
    options: [
      { value: "INR", label: "INR" },
      { value: "USD", label: "USD" },
    ],
    value: v.currency ?? "INR",
    required: true,
  },
  { name: "unit_cost_minor", label: "Price per unit", type: "money", value: v.unit_cost_minor, required: true },
  { name: "moq", label: "Minimum order", type: "number", min: 1, value: v.moq ?? 1, required: true },
  {
    name: "available_quantity",
    label: "Available now",
    type: "number",
    min: 0,
    value: v.available_quantity ?? 0,
    required: true,
  },
  {
    name: "lead_time_days",
    label: "Days to make or buy",
    type: "number",
    min: 0,
    value: v.lead_time_days ?? 0,
    required: true,
  },
  { name: "manufacturer", label: "Made by", value: v.manufacturer },
  {
    name: "source_location",
    label: "Where it comes from",
    value: v.source_location,
    placeholder: "Kondapalli, Andhra Pradesh",
  },
  { name: "origin_country", label: "Country of origin", value: v.origin_country ?? "IN", required: true },
  { name: "hs_code", label: "Customs code (HS), if you know it", value: v.hs_code },
  { name: "supplier_sku", label: "Your product code", value: v.supplier_sku },
  { name: "weight_g", label: "Weight in grams", type: "number", min: 0, value: v.weight_g ?? 0, required: true },
  { name: "length_mm", label: "Length, mm", type: "number", min: 0, value: v.length_mm ?? 0, required: true },
  { name: "width_mm", label: "Width, mm", type: "number", min: 0, value: v.width_mm ?? 0, required: true },
  { name: "height_mm", label: "Height, mm", type: "number", min: 0, value: v.height_mm ?? 0, required: true },
  { name: "packaging", label: "Packaging", value: v.packaging },
  { name: "payment_terms", label: "Payment terms for this product", value: v.payment_terms },
  { name: "description", label: "Description", type: "textarea", value: v.description },
];
