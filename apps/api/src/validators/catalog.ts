import { z } from "zod";
import { KINDS } from "@alankara/shared/utilities/fields";
import { picture } from "./website";
import { ENTITIES, LAYOUTS } from "@alankara/shared/utilities/layouts";
import { count, country, key, minor, minorOrZero, nullable, quantity, required, text, uuid } from "./fields";

const slug = z
  .string()
  .trim()
  .max(80)
  .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, "Use small letters, numbers and dashes for the web address.");
const value = z.union([z.string().max(4000), z.number(), z.boolean(), z.array(z.string().max(100)).max(50)]);
const moment = nullable(z.iso.datetime({ offset: true }));
export const ids = z.object({ ids: z.array(uuid).max(1000) });
export const field = z.object({
  entity: z.enum(ENTITIES),
  key: z
    .string()
    .regex(/^([a-z][a-z0-9_]{1,40})?$/)
    .default(""),
  label: required("the name of the field", 80),
  help: text(300),
  kind: z.enum(KINDS),
  unit: text(20),
  required: z.boolean().default(false),
  default_value: nullable(value),
  makes_variants: z.boolean().default(false),
  all_categories: z.boolean().default(false),
  show_if: z
    .object({ field: z.string().max(41), in: z.array(z.string().max(100)).max(50) })
    .partial()
    .default({}),
  show_as_filter: z.boolean().default(false),
  show_on_site: z.boolean().default(true),
  show_in_list: z.boolean().default(false),
  section: required("the section", 60).default("Details"),
  active: z.boolean().default(true),
  categories: z.array(z.object({ category_id: uuid, required: z.boolean().default(false) })).optional(),
});
export type FieldInput = z.output<typeof field>;
export const choice = z.object({
  label: required("the text of the choice", 80),
  group_value: z
    .string()
    .regex(/^[a-z0-9_]{0,60}$/)
    .default(""),
  swatch: z
    .string()
    .regex(/^(#[0-9a-fA-F]{6})?$/, "Choose a color.")
    .default(""),
  active: z.boolean().default(true),
});
export type ChoiceInput = z.output<typeof choice>;
export const layout = z.object({
  entity: z.enum(ENTITIES),
  kind: z.enum(LAYOUTS),
  items: z.array(z.object({ key: z.string().max(80), hidden: z.boolean().default(false) })).max(100),
});
export const statusLabel = z.object({
  entity: z.string().max(40),
  status: z.string().max(40),
  /** Empty: back to the original word. */
  label: text(40),
  tone: z.enum(["plain", "wait", "move", "done", "stop"]).default("plain"),
});
export const category = z.object({
  parent_id: nullable(uuid),
  name: required("the name", 80),
  name_local: text(80),
  slug: slug.default(""),
  description: text(1000),
  image_path: picture.optional(),
  sku_prefix: z
    .string()
    .trim()
    .regex(/^[A-Z0-9]{0,6}$/, "Use up to six capital letters.")
    .default(""),
  hs_code: text(20),
  google_category: text(200),
  shopify_category_id: text(100),
  show_on_site: z.boolean().default(true),
  featured: z.boolean().default(false),
  active: z.boolean().default(true),
});
export type CategoryInput = z.output<typeof category>;
export const collection = z
  .object({
    name: required("the name", 80),
    slug: slug.default(""),
    description: text(1000),
    image_path: picture.optional(),
    kind: z.enum(["manual", "rule"]).default("manual"),
    rule: z
      .object({
        newer_than_days: quantity.max(3650),
        max_price_minor: minor,
        min_price_minor: minor,
        on_sale: z.boolean(),
      })
      .partial()
      .default({}),
    visible_from: moment,
    visible_to: moment,
    show_on_site: z.boolean().default(true),
    featured: z.boolean().default(false),
    product_ids: z.array(uuid).max(1000).optional(),
  })
  .refine((v) => v.kind === "manual" || Object.keys(v.rule).length, {
    path: ["rule"],
    message: "Choose at least one rule.",
  });
export type CollectionInput = z.output<typeof collection>;

const words = z.array(z.string().trim().min(1).max(40)).max(40);
export const newProduct = z.object({ name: required("the product name"), category_id: nullable(uuid) });
/** Any part of a product. Only what is sent is changed. */
export const productDraft = z
  .object({
    name: required("the product name"),
    category_id: uuid.nullable(),
    slug,
    display_name: z.string().trim().max(200),
    short_description: z.string().trim().max(300),
    description: z.string().trim().max(5000),
    brand: z.string().trim().max(100),
    origin_country: country,
    hs_code: z.string().trim().max(20),
    care_instructions: z.string().trim().max(2000),
    tags: words,
    search_keywords: words,
    unit: z.string().trim().max(20),
    length_mm: count,
    width_mm: count,
    height_mm: count,
    video_url: z.union([z.literal(""), z.url({ protocol: /^https$/ })]),
    compliance_status: z.enum(["pending", "cleared", "blocked"]),
    compliance_notes: z.string().trim().max(2000),
    site_mode: z.enum(["sell", "coming_soon"]),
    publish_at: z.iso.datetime({ offset: true }).nullable(),
    featured: z.boolean(),
    badge: z.string().trim().max(30),
    web_sort: z.number().int().min(-1000).max(100000),
    meta_title: z.string().trim().max(70),
    meta_description: z.string().trim().max(170),
    sold_out: z.enum(["default", "show", "hide"]),
    default_supplier_id: uuid.nullable(),
    details: z.record(z.string().max(41), z.union([value, z.null()])),
    collection_ids: z.array(uuid).max(100),
    related_ids: z.array(uuid).max(20),
    /** The time of the version you are editing. A newer one on the server is refused, not overwritten. */
    expected_updated_at: z.iso.datetime({ offset: true }),
  })
  .partial();
export type ProductDraft = z.output<typeof productDraft>;
export const productCopy = z.object({ name: required("the product name") });
const sku = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{2,60}$/, "Use letters, numbers, dots or dashes for the SKU.");
export const newVariants = z.object({
  combinations: z
    .array(z.record(z.string().max(41), z.string().max(80)))
    .min(1)
    .max(100),
});
export const variantRows = z.object({
  variants: z
    .array(
      z
        .object({
          id: uuid,
          sku,
          barcode: z
            .union([
              z.literal(""),
              z
                .string()
                .trim()
                .regex(/^[A-Za-z0-9-]{4,40}$/, "Use 4 to 40 letters or numbers."),
            ])
            .nullable()
            .transform((v) => v || null),
          weight_g: count,
          active: z.boolean(),
          reorder_level: count,
          reorder_quantity: quantity,
          safety_stock: count,
          packaging_cost_minor: minorOrZero,
          price_minor: minor,
          sale_price_minor: minor.nullable(),
          sale_from: z.iso.datetime({ offset: true }).nullable(),
          sale_to: z.iso.datetime({ offset: true }).nullable(),
          min_price_minor: minor.nullable(),
          price_reason: z.string().trim().max(500),
        })
        .partial()
        .required({ id: true }),
    )
    .min(1)
    .max(100),
});
export type VariantRows = z.output<typeof variantRows>;
export const images = z.object({
  images: z.array(z.object({ document_id: uuid, alt: text(200), variant_id: nullable(uuid) })).max(60),
});
export const openingStock = z.object({
  idempotency_key: key,
  bin_id: uuid,
  /** True when Druthion Books already counts these goods, so no entry is sent. */
  in_books: z.boolean(),
  lines: z
    .array(z.object({ variant_id: uuid, quantity, unit_cost_minor: minorOrZero }))
    .min(1)
    .max(100),
});
export type OpeningStock = z.output<typeof openingStock>;
export const publishing = z.object({ mode: z.enum(["sell", "coming_soon"]), note: text(500) });
export const note = z.object({ note: text(500) });
