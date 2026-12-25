import { guide } from "./guide";
import { z } from "zod";
import { list } from "./responses";
import { rows, stamp } from "./rows";
import { siteProduct } from "./site";

const s = z.string(),
  n = z.number(),
  b = z.boolean();
const many = <T extends z.ZodType>(row: T) => z.array(row);
export const fieldShape = z.object({
  id: s,
  entity: s,
  key: s,
  label: s,
  help: s,
  kind: z.enum(["choice", "multi_choice", "text", "long_text", "number", "date", "yes_no"]),
  unit: s,
  required: b,
  default_value: z.union([s, n, b, many(s)]).nullable(),
  makes_variants: b,
  all_categories: b,
  show_if: z.object({ field: s.optional(), in: many(s).optional() }),
  show_as_filter: b,
  show_on_site: b,
  show_in_list: b,
  section: s,
  sort: n,
  active: b,
  choices: many(z.object({ id: s, value: s, label: s, group_value: s, swatch: s, active: b })),
  categories: many(z.object({ category_id: s, required: b })),
});
const layoutItem = z.object({ key: s, hidden: b });
const check = z.object({
  key: s,
  step: s,
  field: s,
  severity: z.enum(["blocker", "warning", "info"]),
  ok: b,
  wrong: b,
  label: s,
  message: s,
});
export const stepState = z.enum(["not_started", "in_progress", "completed", "needs_attention", "blocked", "optional"]);
export const editorShape = z.object({
  guide,
  product: rows.products,
  crumbs: many(z.object({ id: s, name: s })),
  field_ids: many(s),
  variants: many(
    rows.variants.extend({
      on_hand: n,
      reserved: n,
      free: n,
      cost_minor: n.nullable(),
      cost_final: b,
      removable: b,
    }),
  ),
  photos: many(
    z.object({
      document_id: s,
      filename: s,
      alt: s,
      variant_id: s.nullable(),
      url: s.nullable(),
    }),
  ),
  collection_ids: many(s),
  related_ids: many(s),
  review: z.object({
    checks: many(check),
    steps: many(z.object({ key: s, state: stepState, reason: s })),
    blockers: n,
    orphans: many(s),
    checkout: z.enum(["practice", "shopify"]).nullable(),
    checkout_problem: s,
  }),
  live: z.object({ version: n, published_at: stamp, slug: s }).nullable(),
  changed: b,
  changes: many(z.object({ label: s, before: s, after: s })),
});
export const catalogAnswers = {
  "/config/:entity": z.object({
    fields: many(fieldShape),
    layouts: many(z.object({ entity: s, kind: s, config: z.object({ items: many(layoutItem).default([]) }) })),
    /** Short lists used on many screens: unit, payment_method, return_reason. */
    lists: many(z.object({ list: s, value: s, label: s })),
  }),
  "/config/statuses": z.object({
    labels: many(z.object({ entity: s, status: s, label: s, tone: s })),
    known: many(z.object({ entity: s, status: s })),
  }),
  "/categories": many(rows.categories.extend({ products: n })),
  "/collections": many(rows.collections.extend({ products: n })),
  "/collections/:id": rows.collections.extend({ product_ids: many(s) }),
  "/products/:id/draft": editorShape,
  "/products/:id/versions": many(
    z.object({ version: n, live: b, note: s, published_at: stamp, published_by: s.nullable() }),
  ),
  "/products/:id/preview": siteProduct,
};
export type Editor = z.output<typeof editorShape>;
export type FieldRow = z.output<typeof fieldShape>;
export { list };
