import type { SiteVersion, Sort } from "@alankara/shared/dto/site";
import { choiceLabel, type FieldDef, type Value } from "@alankara/shared/utilities/fields";

/** Filters, search and sorting of the website, over products that are already loaded. No database, so it is easy to prove. */
export type Checkout = "practice" | "shopify" | null;
export type Reason = "ok" | "coming_soon" | "no_price" | "sold_out" | "no_checkout" | "not_synced";
export type SiteStock = Map<string, { free: number; active: boolean }>;
type Variant = SiteVersion["variants"][number];
/** The one place that decides whether something can be bought. The website, the cart and Admin all ask it. */
export function purchasable(p: {
  mode: SiteVersion["mode"];
  price: number | null;
  free: number;
  checkout: Checkout;
  synced: boolean;
}): Reason {
  if (p.mode === "coming_soon") return "coming_soon";
  if (!p.price) return "no_price";
  if (p.free <= 0) return "sold_out";
  if (!p.checkout) return "no_checkout";
  if (p.checkout === "shopify" && !p.synced) return "not_synced";
  return "ok";
}
/** The price now. A sale counts between its dates only, and only when it is really lower. */
export function priceNow(
  v: Pick<Variant, "price_minor" | "sale_price_minor" | "sale_from" | "sale_to">,
  now = new Date(),
) {
  const sale =
    v.price_minor !== null &&
    v.sale_price_minor !== null &&
    v.sale_price_minor < v.price_minor &&
    (!v.sale_from || new Date(v.sale_from) <= now) &&
    (!v.sale_to || new Date(v.sale_to) > now);
  return sale ? { price: v.sale_price_minor, was: v.price_minor } : { price: v.price_minor, was: null };
}

export type Item = {
  id: string;
  data: SiteVersion;
  published_at: Date | null;
  featured: boolean;
  web_sort: number;
  /** Slugs of its category and every category above it. */
  categories: string[];
  collections: string[];
  /** Names a customer may type, besides those in the product itself. */
  words: string;
  variants: (Variant & { price: number | null; was: number | null; free: number; buy: Reason })[];
};
export type Query = {
  q?: string;
  category?: string;
  collection?: string;
  sort?: Sort;
  page?: number;
  min?: number;
  max?: number;
  in_stock?: boolean;
  on_sale?: boolean;
  choices?: Record<string, string[]>;
};
export const PAGE_SIZE = 24;
const list = (v: Value | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [String(v)]);
const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** Emerald green is found under Green: a choice with a wider value counts as that one. */
export const filterValue = (f: Pick<FieldDef, "choices">, v: string) =>
  f.choices.find((c) => c.value === v)?.group_value || v;

export function haystack(i: Item, fields: FieldDef[]) {
  const d = i.data,
    named = fields.flatMap((f) =>
      [...list(d.details[f.key]), ...i.variants.flatMap((v) => v.options[f.key] ?? [])].map((x) =>
        f.kind === "yes_no" ? (x === "true" ? f.label : "") : `${choiceLabel(f, x)} ${filterValue(f, x)}`,
      ),
    );
  return plain(
    [d.name, d.short, d.brand, ...d.tags, ...d.keywords, ...i.variants.map((v) => v.sku), i.words, ...named].join(" "),
  );
}
type Part = "category" | "collection" | "q" | "price" | "stock" | "sale" | `f:${string}`;
/** Does the product fit? `skip` leaves one part out, `instead` replaces the choices of one filter. */
function fits(i: Item, q: Query, fields: FieldDef[], skip?: Part, instead?: Record<string, string[]>): boolean {
  if (skip !== "category" && q.category && !i.categories.includes(q.category)) return false;
  if (skip !== "collection" && q.collection && !i.collections.includes(q.collection)) return false;
  if (skip !== "q" && q.q) {
    const all = haystack(i, fields);
    if (
      !plain(q.q)
        .split(/\s+/)
        .filter(Boolean)
        .every((w) => all.includes(w))
    )
      return false;
  }
  const wanted = { ...q.choices, ...instead },
    active = fields.filter((f) => wanted[f.key]?.length && (skip !== `f:${f.key}` || instead?.[f.key])),
    has = (f: FieldDef, values: string[]) => values.some((v) => wanted[f.key]!.includes(filterValue(f, v)));
  for (const f of active) if (!f.makes_variants && !has(f, list(i.data.details[f.key]))) return false;
  const options = active.filter((f) => f.makes_variants),
    price = skip !== "price" && (q.min !== undefined || q.max !== undefined),
    stock = skip !== "stock" && q.in_stock,
    sale = skip !== "sale" && q.on_sale;
  if (!options.length && !price && !stock && !sale) return true;
  // Color, size, price and stock must all be true of one and the same variant.
  return i.variants.some(
    (v) =>
      options.every((f) => v.options[f.key] !== undefined && has(f, [v.options[f.key]!])) &&
      (!price || (v.price !== null && v.price >= (q.min ?? 0) && v.price <= (q.max ?? Infinity))) &&
      (!stock || v.free > 0) &&
      (!sale || v.was !== null),
  );
}
const lowest = (i: Item) => Math.min(...i.variants.map((v) => v.price ?? Infinity));
const cut = (i: Item) => Math.max(0, ...i.variants.map((v) => (v.was && v.price ? 1 - v.price / v.was : 0)));
const soldOut = (i: Item) => i.data.mode === "sell" && i.variants.every((v) => v.free <= 0);
const time = (i: Item) => i.published_at?.getTime() ?? 0;
const ORDER: Record<Sort, (a: Item, b: Item) => number> = {
  featured: (a, b) => Number(b.featured) - Number(a.featured) || a.web_sort - b.web_sort || time(b) - time(a),
  newest: (a, b) => time(b) - time(a),
  price_up: (a, b) => lowest(a) - lowest(b),
  price_down: (a, b) => lowest(b) - lowest(a),
  name: (a, b) => a.data.name.localeCompare(b.data.name),
  name_down: (a, b) => b.data.name.localeCompare(a.data.name),
  discount: (a, b) => cut(b) - cut(a),
};
/** Sold-out products always come last, whatever the order. */
export const arrange = (items: Item[], sort: Sort = "featured") =>
  [...items].sort((a, b) => Number(soldOut(a)) - Number(soldOut(b)) || ORDER[sort](a, b) || a.id.localeCompare(b.id));

export function searchCatalog(items: Item[], fields: FieldDef[], q: Query) {
  const found = arrange(
      items.filter((i) => fits(i, q, fields)),
      q.sort,
    ),
    pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE)),
    page = Math.min(Math.max(1, q.page ?? 1), pages);
  const filters = fields
    .filter((f) => ["choice", "multi_choice", "yes_no"].includes(f.kind))
    .map((f) => {
      const near = items.filter((i) => fits(i, q, fields, `f:${f.key}`)),
        chosen = q.choices?.[f.key] ?? [],
        present = new Set(
          near.flatMap((i) =>
            (f.makes_variants ? i.variants.flatMap((v) => v.options[f.key] ?? []) : list(i.data.details[f.key]))
              .filter((v) => f.kind !== "yes_no" || v === "true")
              .map((v) => filterValue(f, v)),
          ),
        );
      chosen.forEach((c) => present.add(c));
      const rank = (v: string) => {
        const at = f.choices.findIndex((c) => c.value === v || c.group_value === v);
        return at < 0 ? 999 : at;
      };
      return {
        key: f.key,
        label: f.label,
        choices: [...present]
          .sort((a, b) => rank(a) - rank(b))
          .map((v) => {
            const c = f.choices.find((x) => x.value === v) ?? f.choices.find((x) => x.group_value === v);
            return {
              value: v,
              label:
                f.kind === "yes_no"
                  ? "Yes"
                  : c?.value === v
                    ? c.label
                    : v[0]!.toUpperCase() + v.slice(1).replaceAll("_", " "),
              swatch: c?.swatch ?? "",
              count: items.filter((i) => fits(i, q, fields, undefined, { [f.key]: [v] })).length,
              chosen: chosen.includes(v),
            };
          }),
      };
    })
    .filter((f) => f.choices.some((c) => c.chosen) || f.choices.length > 1);
  const priced = items
    .filter((i) => fits(i, q, fields, "price"))
    .flatMap((i) => i.variants.flatMap((v) => v.price ?? []));
  return {
    found,
    shown: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: found.length,
    page,
    pages,
    filters,
    price: priced.length ? { min: Math.min(...priced), max: Math.max(...priced) } : null,
    in_stock: items.filter((i) => fits(i, { ...q, in_stock: true }, fields)).length,
    on_sale: items.filter((i) => fits(i, { ...q, on_sale: true }, fields)).length,
    inCategory: (slug: string) => items.filter((i) => fits(i, { ...q, category: slug }, fields)).length,
  };
}
/** A rule collection fills itself: new products, a price limit, or everything on sale. */
export function followsRule(
  i: Item,
  rule: { newer_than_days?: number; max_price_minor?: number; min_price_minor?: number; on_sale?: boolean },
  now = Date.now(),
) {
  if (!Object.keys(rule).length) return false;
  if (rule.newer_than_days && time(i) < now - rule.newer_than_days * 86_400_000) return false;
  if (rule.on_sale && !i.variants.some((v) => v.was !== null)) return false;
  return (
    (!rule.max_price_minor && !rule.min_price_minor) ||
    i.variants.some(
      (v) =>
        v.price !== null && v.price <= (rule.max_price_minor ?? Infinity) && v.price >= (rule.min_price_minor ?? 0),
    )
  );
}
