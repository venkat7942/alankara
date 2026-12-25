import type { SiteCard, SiteProduct, SiteVersion, Sort } from "@alankara/shared/dto/site";
import { homeSection, SORTS } from "@alankara/shared/dto/site";
import { choiceLabel, showValue, type FieldDef } from "@alankara/shared/utilities/fields";
import type { Actor } from "@alankara/shared/types/actor";
import { connected } from "@/config/env";
import { publicUrl } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import { read, readPublic, type Tx } from "@/repositories/db";
import * as site from "@/repositories/site";
import { notFound } from "@/utilities/errors";
import { photoLinks } from "./admin";
import { requireStaff } from "./common";
import { lineage } from "./config";
import { facts, photoPath, snapshot } from "./products";
import { copies } from "./pictures";
import {
  arrange,
  followsRule,
  priceNow,
  purchasable,
  searchCatalog,
  type Checkout,
  type Item,
  type Query,
} from "./site-search";

/** The public website. Everything here is read by a database role that can see published content only. */
type Shop = Awaited<ReturnType<typeof site.shop>>;
/** Shopify needs both its sign-in and the token of its Headless channel. The practice checkout never stands in for it. */
export const checkoutOf = (shop: Shop): Checkout =>
  connected.checkout() ? "shopify" : shop.is_demo && !connected.shopify() ? "practice" : null;
type Catalog = Awaited<ReturnType<typeof load>>;

export async function load(tx: Tx) {
  const shop = await site.shop(tx),
    all = await site.everything(tx);
  const every = itemsOf(shop, all);
  // `items` fills the lists. `every` also has the sold-out products that are kept out of them, so shared links,
  // wishlists and carts still know them.
  return { shop, ...all, every, items: every.filter((i) => !i.unlisted) };
}
type Parts = Awaited<ReturnType<typeof site.everything>>;
function itemsOf(shop: Shop, all: Parts): (Item & { unlisted: boolean })[] {
  const free = new Map(all.stock.map((s) => [s.variant_id, s])),
    synced = new Set(all.sellable.map((s) => s.variant_id)),
    checkout = checkoutOf(shop);
  const items = all.products.map((p) => {
    const line = lineage(all.categories, p.data.category_id),
      mine = all.members.filter((m) => m.product_id === p.id).map((m) => m.collection_id),
      collections = all.collections.filter((c) => c.kind === "manual" && mine.includes(c.id));
    return {
      id: p.id,
      data: p.data,
      published_at: p.published_at,
      featured: p.data.featured,
      web_sort: p.web_sort,
      sold_out: p.sold_out,
      categories: line.map((c) => c.slug),
      collections: collections.map((c) => c.slug),
      words: [...line.flatMap((c) => [c.name, c.name_local]), ...collections.map((c) => c.name)].join(" "),
      variants: p.data.variants
        .filter((v) => free.get(v.id)?.active !== false)
        .map((v) => {
          const now = priceNow(v),
            units = free.get(v.id)?.free ?? 0;
          return {
            ...v,
            ...now,
            free: units,
            buy: purchasable({ mode: p.data.mode, price: now.price, free: units, checkout, synced: synced.has(v.id) }),
          };
        }),
    };
  });
  for (const c of all.collections.filter((x) => x.kind === "rule"))
    for (const i of items) if (followsRule(i, c.rule)) i.collections.push(c.slug);
  return items.map((i) => {
    const rule = i.sold_out === "default" ? (shop.sold_out ?? "show") : i.sold_out;
    return {
      ...i,
      unlisted: rule === "hide" && i.data.mode !== "coming_soon" && !i.variants.some((v) => v.free > 0),
    };
  });
}
const picture = (i: SiteVersion["images"][number], url: (path: string) => string = publicUrl) => {
  const [small, medium, large] = copies(i.path).map(url) as [string, string, string];
  return { small, medium, large, alt: i.alt, width: i.width, height: i.height, variant_id: i.variant_id };
};
/** The photo of this variant, or else the first one. */
export const pictureOf = (i: Item, variantId: string) => {
  const x = i.data.images.find((p) => p.variant_id === variantId) ?? i.data.images[0];
  return x ? picture(x) : null;
};
export const optionText = (c: Pick<Catalog, "fields">, options: Record<string, string>) =>
  Object.entries(options)
    .map(([key, value]) =>
      choiceLabel(
        c.fields.find((f) => f.key === key),
        value,
      ),
    )
    .join(", ");
/** "Only n left" at the limit from Settings, or always when the owner shows exact numbers. */
const leftOf = (shop: Shop, free: number) =>
  free > 0 && (shop.exact_stock || free <= (shop.low_stock_at ?? 3)) ? free : null;
const best = (i: Item) =>
  i.variants.find((v) => v.buy === "ok")?.buy ??
  i.variants[0]?.buy ??
  (i.data.mode === "coming_soon" ? "coming_soon" : "sold_out");

function cardOf(c: Pick<Catalog, "shop" | "fields">, i: Item): SiteCard {
  const priced = i.variants.filter((v) => v.price !== null),
    from = priced.length ? priced.reduce((a, b) => (b.price! < a.price! ? b : a)) : null,
    color = c.fields.find((f) => f.key === "color"),
    colors = [...new Set(i.variants.flatMap((v) => v.options.color ?? []))],
    free = i.variants.reduce((n, v) => n + v.free, 0);
  return {
    id: i.id,
    slug: i.data.slug,
    name: i.data.name,
    short: i.data.short,
    badge: i.data.badge,
    image: i.data.images[0] ? picture(i.data.images[0]) : null,
    second_image: i.data.images[1] ? picture(i.data.images[1]) : null,
    from_minor: from?.price ?? null,
    to_minor: priced.length ? Math.max(...priced.map((v) => v.price!)) : null,
    was_minor: from?.was ?? null,
    buy: best(i),
    left: i.data.mode === "sell" ? leftOf(c.shop, free) : null,
    colors: colors.map((v) => ({
      label: choiceLabel(color, v),
      swatch: color?.choices.find((x) => x.value === v)?.swatch ?? "",
    })),
    variant_id: i.variants.length === 1 ? i.variants[0]!.id : null,
  };
}
type Content = Map<string, { key: string; data: Record<string, never>; published_at: Date }>;
/** A picture of the website itself. Previews pass their own links, because a draft has no public copy yet. */
const wide = (path: string) => (path ? publicUrl(copies(path)[2]!) : "");
const part = <T extends object>(content: Content, key: string) => (content.get(key)?.data ?? {}) as Partial<T>;

export const shop = (assistant: boolean) =>
  readPublic(async (tx) => shopOf(await load(tx), await site.content(tx), assistant));
export function shopOf(c: Catalog, content: Content, assistant: boolean) {
  const now = new Date();
  const news = part<{ text: string; link: string; from: string | null; to: string | null; hidden: boolean }>(
    content,
    "announcement",
  );
  const show =
    news.text && !news.hidden && (!news.from || new Date(news.from) <= now) && (!news.to || new Date(news.to) > now);
  const pages = [...content.keys()].filter((k) => "body" in content.get(k)!.data && content.get(k)!.data["body"]);
  // A link to a page that is not published would lead nowhere, so it is left out.
  const works = (l: { link: string }) => !l.link.startsWith("/pages/") || pages.includes(l.link.slice(7));
  const counts = (slug: string) => c.items.filter((i) => i.categories.includes(slug)).length;
  return {
    name: c.shop.name,
    email: c.shop.email,
    phone: c.shop.phone,
    practice: c.shop.is_demo,
    checkout: checkoutOf(c.shop),
    assistant,
    announcement: show ? { text: news.text!, link: news.link ?? "" } : null,
    navigation: (part<{ links: { label: string; link: string }[] }>(content, "navigation").links ?? []).filter(works),
    footer: {
      text: part<{ text: string }>(content, "footer").text ?? "",
      links: (part<{ links: { label: string; link: string }[] }>(content, "footer").links ?? []).filter(works),
      social: part<{ social: { label: string; link: string }[] }>(content, "footer").social ?? [],
    },
    pages,
    categories: c.categories.map((x) => ({ ...x, image: wide(x.image_path), products: counts(x.slug) })),
    collections: c.collections.map((x) => ({
      ...x,
      image: wide(x.image_path),
      products: c.items.filter((i) => i.collections.includes(x.slug)).length,
    })),
  };
}
export function sectionsOf(c: Catalog, raw: unknown[], pic = wide) {
  return raw.flatMap((r) => {
    const s = homeSection.safeParse(r);
    if (!s.success || s.data.hidden) return [];
    const chosen =
      s.data.kind === "collection"
        ? inCollection(c, s.data.collection)
        : s.data.kind === "featured"
          ? arrange(c.items.filter((i) => i.featured))
          : [];
    if (["collection", "featured"].includes(s.data.kind) && !chosen.length) return [];
    return [
      {
        ...s.data,
        image: pic(s.data.image),
        products: chosen.slice(0, 8).map((i) => cardOf(c, i)),
      },
    ];
  });
}
/** A collection you filled by hand keeps your order. */
function inCollection(c: Catalog, slug: string) {
  const row = c.collections.find((x) => x.slug === slug),
    found = c.items.filter((i) => i.collections.includes(slug));
  if (row?.kind !== "manual") return arrange(found, "newest");
  const place = new Map(c.members.filter((m) => m.collection_id === row.id).map((m) => [m.product_id, m.sort]));
  return found.sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0));
}
export const home = () =>
  readPublic(async (tx) => {
    const c = await load(tx);
    return { sections: sectionsOf(c, part<{ sections: unknown[] }>(await site.content(tx), "home").sections ?? []) };
  });

/** Reads the filters from the address: ?f.color=red,green&min=1000&sort=price_up */
export function queryOf(q: URLSearchParams): Query {
  const whole = (k: string) => {
    const n = Number.parseInt(q.get(k) ?? "", 10);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  return {
    q: q.get("q")?.trim().slice(0, 100) || undefined,
    category: q.get("category") || undefined,
    collection: q.get("collection") || undefined,
    sort: SORTS.find((s) => s === q.get("sort")) as Sort | undefined,
    page: whole("page"),
    min: whole("min"),
    max: whole("max"),
    in_stock: q.get("stock") === "1" || undefined,
    on_sale: q.get("sale") === "1" || undefined,
    choices: Object.fromEntries(
      [...q.keys()]
        .filter((k) => k.startsWith("f."))
        .map((k) => [k.slice(2), q.get(k)!.split(",").filter(Boolean).slice(0, 30)]),
    ),
  };
}
export const catalog = (query: Query) =>
  readPublic(async (tx) => {
    const c = await load(tx),
      settings = part<{ order: string[]; hidden: string[] }>(await site.content(tx), "filters"),
      order = settings.order ?? [],
      place = (k: string) => (order.includes(k) ? order.indexOf(k) : 1000),
      filters = c.fields
        .filter((f) => f.show_as_filter && !settings.hidden?.includes(f.key))
        .sort((a, b) => place(a.key) - place(b.key));
    const category = query.category ? c.categories.find((x) => x.slug === query.category) : undefined,
      collection = query.collection ? c.collections.find((x) => x.slug === query.collection) : undefined;
    if (query.category && !category) throw notFound("That category");
    if (query.collection && !collection) throw notFound("That collection");
    const byHand = collection?.kind === "manual" && !query.sort;
    const r = searchCatalog(c.items, filters, query),
      shown = byHand
        ? inCollection(c, collection.slug)
            .filter((i) => r.found.includes(i))
            .slice((r.page - 1) * 24, r.page * 24)
        : r.shown;
    return {
      products: shown.map((i) => cardOf(c, i)),
      total: r.total,
      page: r.page,
      pages: r.pages,
      title: collection?.name ?? category?.name ?? "",
      title_local: category?.name_local ?? "",
      description: collection?.description ?? category?.description ?? "",
      crumbs: category ? lineage(c.categories, category.id).reverse() : [],
      price: r.price,
      in_stock: r.in_stock,
      on_sale: r.on_sale,
      subcategories: c.categories
        .filter((x) => x.parent_id === (category?.id ?? null))
        .map((x) => ({ slug: x.slug, name: x.name, count: r.inCategory(x.slug) }))
        .filter((x) => x.count),
      filters: r.filters,
    };
  });

function pageOf(c: Catalog, i: Item, url?: (path: string) => string): SiteProduct {
  const d = i.data,
    keys = [...new Set(i.variants.flatMap((v) => Object.keys(v.options)))],
    options = c.fields.filter((f) => keys.includes(f.key)),
    others = d.related.flatMap((id) => c.items.find((x) => x.id === id) ?? []),
    near = arrange(c.items.filter((x) => x.id !== i.id && !others.includes(x) && x.categories[0] === i.categories[0]));
  const facts = c.fields
    .filter((f) => !f.makes_variants && f.key !== "size_chart" && d.details[f.key] !== undefined)
    .map((f) => ({ key: f.key, label: f.label, text: showValue(f, d.details[f.key]) }))
    .filter((f) => f.text);
  return {
    id: i.id,
    slug: d.slug,
    name: d.name,
    short: d.short,
    description: d.description,
    brand: d.brand,
    origin: d.origin,
    care: d.care,
    unit: d.unit,
    video: d.video,
    badge: d.badge,
    crumbs: lineage(c.categories, d.category_id).reverse(),
    images: d.images.map((x) => picture(x, url)),
    options: options.map((f) => optionOf(f, i)),
    facts,
    size_chart: String(d.details.size_chart ?? ""),
    variants: i.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      title: v.title,
      options: v.options,
      price_minor: v.price,
      was_minor: v.was,
      buy: v.buy,
      left: d.mode === "sell" ? leftOf(c.shop, v.free) : null,
      most: Math.min(v.free, 20),
    })),
    collections: c.collections.filter((x) => i.collections.includes(x.slug)),
    related: [...others, ...near].slice(0, 4).map((x) => cardOf(c, x)),
    meta_title: d.meta_title || d.name,
    meta_description: d.meta_description || d.short || d.description.slice(0, 160),
    published_at: i.published_at && (i.published_at.toISOString() as never),
  };
}
const optionOf = (f: FieldDef, i: Item) => {
  const used = new Set(i.variants.map((v) => v.options[f.key]));
  return {
    key: f.key,
    label: f.label,
    choices: f.choices
      .filter((x) => used.has(x.value))
      .map((x) => ({ value: x.value, label: x.label, swatch: x.swatch })),
  };
};
export const product = (slug: string) =>
  readPublic(async (tx) => {
    const c = await load(tx),
      i = c.every.find((x) => x.data.slug === slug);
    if (i) return pageOf(c, i);
    // A sold-out product that is hidden from lists still answers at its own address, so shared links do not break.
    const moved = await site.movedTo(tx, `/products/${slug}`);
    if (moved) return { moved_to: moved };
    throw notFound("That product");
  });
/** Cards by id, for the wishlist and recently viewed. Products that left the website are simply missing. */
export const cards = (ids: string[]) =>
  readPublic(async (tx) => {
    const c = await load(tx);
    return ids.flatMap((id) => {
      const i = c.every.find((x) => x.id === id);
      return i ? [cardOf(c, i)] : [];
    });
  });
export const page = (key: string) =>
  readPublic(async (tx) => {
    const row = (await site.content(tx)).get(key),
      data = row?.data as { title?: string; body?: string } | undefined;
    if (!row || !data?.body) throw notFound("That page");
    return { key, title: data.title ?? "", body: data.body, published_at: row.published_at };
  });
export const sitemap = () =>
  readPublic(async (tx) => {
    const c = await load(tx),
      content = await site.content(tx);
    return {
      products: c.items.map((i) => ({ slug: i.data.slug, updated: i.published_at ?? new Date() })),
      categories: c.categories.filter((x) => c.items.some((i) => i.categories.includes(x.slug))).map((x) => x.slug),
      collections: c.collections.filter((x) => c.items.some((i) => i.collections.includes(x.slug))).map((x) => x.slug),
      pages: [...content].filter(([, v]) => (v.data as { body?: string }).body).map(([k]) => k),
    };
  });

/** The product page as it would look, for staff only. Photos come from private storage through short-lived links. */
export async function preview(actor: Actor, id: string) {
  requireStaff(actor);
  const c = await readPublic(load);
  const { data, f } = await read(actor, async (tx) => {
    const f = await facts(tx, id);
    return { f, data: await snapshot(tx, (await base.find(tx, "products", { id }))!) };
  });
  const links = await photoLinks(f.photos.map((p) => p.path)),
    url = (path: string) => {
      const photo = f.photos.find((p) => path.startsWith(photoPath(id, p.document_id)));
      return (photo && links[photo.path]) ?? "";
    };
  const [item] = itemsOf({ ...c.shop, sold_out: "show" }, {
    ...c,
    products: [{ id, data, published_at: null, featured: false, web_sort: 0, sold_out: "show" }],
    stock: f.variants.map((v) => ({ variant_id: v.id, free: v.free, active: v.active })),
    members: f.collection_ids.map((collection_id) => ({ collection_id, product_id: id, sort: 0 })),
  } as unknown as Parts);
  if (!item) throw notFound("Product");
  return pageOf(c, item, url);
}
