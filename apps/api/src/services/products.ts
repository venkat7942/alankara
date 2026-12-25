import type { SiteVersion } from "@alankara/shared/dto/site";
import { copyFile } from "@/integrations/supabase-admin";
import { connected } from "@/config/env";
import * as base from "@/repositories/base";
import * as catalog from "@/repositories/catalog";
import * as stock from "@/repositories/stock";
import { read, write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import {
  checkDetails,
  choiceLabel,
  showValue,
  slugOf,
  type FieldDef,
  type Values,
} from "@alankara/shared/utilities/fields";
import { AppError, conflict, invalid, notFound } from "@/utilities/errors";
import type { ProductDraft, VariantRows } from "@/validators/catalog";
import { photoLinks } from "./admin";
import { audit, business, defaultWarehouse, requireRole, requireStaff } from "./common";
import * as guide from "./guide";
import { fieldsOf, lineage } from "./config";
import { recordPrice, resync } from "./costing";
import type { Checkout } from "./site-search";

type Product = base.Row<"products">;
/** Text arrays go to the database in its own notation. */
const words = (list: string[] | undefined) =>
  list && (`{${[...new Set(list)].map((w) => JSON.stringify(w)).join(",")}}` as unknown as string[]);
export const siteName = (p: Pick<Product, "name" | "display_name">) => p.display_name || p.name;

/** How a customer can pay. Shopify when it is connected, the practice checkout in a practice database, otherwise none. */
export async function checkoutKind(tx: Tx): Promise<{ kind: Checkout; problem: string }> {
  if (connected.shopify()) {
    if (!connected.checkout())
      return { kind: null, problem: "Add the token of Shopify's Headless channel first. See Settings, Connections." };
    const warehouse = await base.find(tx, "warehouses", { is_default: true });
    const linked =
      warehouse &&
      (await base.find(tx, "integration_mappings", {
        provider: "shopify",
        entity: "location",
        internal_id: warehouse.id,
      }));
    return linked
      ? { kind: "shopify", problem: "" }
      : { kind: null, problem: "Link your warehouse to a Shopify location first." };
  }
  if ((await business(tx)).is_demo) return { kind: "practice", problem: "" };
  return { kind: null, problem: "No checkout is connected. Connect Shopify, or publish as Coming Soon." };
}

export function create(actor: Actor, input: { name: string; category_id: string | null }) {
  requireRole(actor, "sales", "procurement");
  return write(actor, (tx) => createIn(tx, actor, input));
}
export async function createIn(tx: Tx, actor: Actor, input: { name: string; category_id: string | null }) {
  const category = input.category_id ? await base.find(tx, "categories", { id: input.category_id }) : null;
  if (input.category_id && !category) throw notFound("Category");
  const row = await base.insert(tx, "products", {
    name: input.name,
    category_id: category?.id ?? null,
    category: category?.name ?? "",
    hs_code: category?.hs_code ?? "",
    slug: await catalog.freeSlug(tx, "products", slugOf(input.name) || "product"),
    status: "draft",
  });
  await audit(tx, actor, "product.created", "product", row.id, { name: row.name });
  return row;
}
/** A product first seen on a bill: a draft with one variant, to be finished and photographed later. */
export async function createWithVariant(tx: Tx, actor: Actor, input: { name: string; category_id: string | null }) {
  const p = await createIn(tx, actor, input);
  return base.insert(tx, "variants", {
    product_id: p.id,
    sku: await freeSku(tx, await codeOf(tx, p)),
    title: "Default",
    attributes: {},
  });
}
/** Saves any part of the draft. Customers keep seeing the published version until Publish Changes. */
export function save(actor: Actor, id: string, input: ProductDraft) {
  requireRole(actor, "sales", "procurement");
  return write(actor, async (tx) => {
    const p = await base.lock(tx, "products", id, "Product");
    if (input.expected_updated_at && new Date(input.expected_updated_at).getTime() !== p.updated_at.getTime())
      throw new AppError(
        409,
        "changed_elsewhere",
        "This product was changed in another tab. Reload it to see that version. What you typed here is still on this page.",
      );
    const { details, tags, search_keywords, collection_ids, related_ids, ...plain } = input;
    delete plain.expected_updated_at;
    if (plain.compliance_status !== undefined && plain.compliance_status !== p.compliance_status)
      requireRole(actor, "procurement");
    const values: Parameters<typeof base.update<"products">>[3] = { ...plain, updated_at: new Date() };
    if (plain.category_id !== undefined && plain.category_id !== p.category_id) {
      const c = plain.category_id ? await base.find(tx, "categories", { id: plain.category_id }) : null;
      if (plain.category_id && !c) throw notFound("Category");
      values.category = c?.name ?? "";
      if (!p.hs_code && c?.hs_code && plain.hs_code === undefined) values.hs_code = c.hs_code;
    }
    if (plain.slug !== undefined) {
      const wanted = plain.slug || slugOf(plain.name ?? p.name) || "product";
      values.slug = await catalog.freeSlug(tx, "products", wanted, id);
      if (plain.slug && values.slug !== plain.slug)
        throw invalid("Another product already uses this web address.", [{ path: "slug", message: "Already used" }]);
    }
    if (tags) values.tags = words(tags);
    if (search_keywords) values.search_keywords = words(search_keywords);
    if (details) {
      const fields = await catalog.fields(tx, "product"),
        stored = p.details as Values;
      const r = checkDetails(fields, { ...stored, ...details }, stored);
      if (r.problems.length)
        throw invalid(
          r.problems[0]!.message,
          r.problems.map((x) => ({ path: `details.${x.key}`, message: x.message })),
        );
      values.details = r.values;
    }
    const row = await base.update(tx, "products", id, values);
    if (collection_ids) await catalog.setProductCollections(tx, id, collection_ids);
    if (related_ids)
      await catalog.setRelated(
        tx,
        id,
        related_ids.filter((x) => x !== id),
      );
    const before = Object.fromEntries(Object.keys(values).map((k) => [k, p[k as keyof Product]]));
    await audit(tx, actor, "product.updated", "product", id, {
      name: row.name,
      changed: Object.keys(input).filter((k) => k !== "expected_updated_at"),
      before: { ...before, updated_at: undefined },
    });
    await resync(tx, id);
    return row;
  });
}
const touch = (tx: Tx, id: string) => base.update(tx, "products", id, { updated_at: new Date() });

const short = (v: string) => slugOf(v).replaceAll("-", "").toUpperCase().slice(0, 6);
async function codeOf(tx: Tx, p: Product) {
  if (p.code) return p.code;
  const line = lineage(await base.list(tx, "categories"), p.category_id);
  const code = await base.nextNumber(tx, line.find((c) => c.sku_prefix)?.sku_prefix || "ALK");
  await base.update(tx, "products", p.id, { code });
  return code;
}
async function freeSku(tx: Tx, wanted: string) {
  for (let n = 1; ; n++) {
    const sku = n === 1 ? wanted : `${wanted}-${n}`;
    if (!(await base.find(tx, "variants", { sku }))) return sku;
  }
}
const same = (a: object, b: object) => {
  const key = (o: object) => JSON.stringify(Object.entries(o).sort(([x], [y]) => x.localeCompare(y)));
  return key(a) === key(b);
};
/** Makes the variants the owner ticked. `[{}]` makes the single variant of a product without options. */
export function addVariants(actor: Actor, productId: string, combinations: Record<string, string>[]) {
  requireRole(actor, "sales", "procurement");
  return write(actor, async (tx) => {
    const p = await base.lock(tx, "products", productId, "Product"),
      fields = (await catalog.fields(tx, "product")).filter((f) => f.makes_variants && f.kind === "choice"),
      existing = await base.list(tx, "variants", { product_id: productId }),
      code = await codeOf(tx, p);
    let made = 0;
    for (const options of combinations) {
      const named = Object.entries(options).map(([key, value]) => {
        const f = fields.find((x) => x.key === key),
          c = f?.choices.find((x) => x.value === value && x.active);
        if (!c) throw invalid(`Choose from the list for ${f?.label ?? key}.`);
        return { sort: f!.sort, label: c.label, value };
      });
      named.sort((a, b) => a.sort - b.sort);
      const found = existing.find((v) => same(v.attributes as object, options));
      if (found) {
        if (!found.active) await base.update(tx, "variants", found.id, { active: true });
        continue;
      }
      await base.insert(tx, "variants", {
        product_id: productId,
        sku: await freeSku(tx, [code, ...named.map((n) => short(n.label))].join("-")),
        title: named.map((n) => n.label).join(" / ") || "Default",
        attributes: options,
      });
      made++;
    }
    // The first real option replaces the placeholder, unless something already refers to it.
    if (combinations.some((c) => Object.keys(c).length))
      for (const v of existing.filter((x) => !Object.keys(x.attributes as object).length))
        if (await catalog.unused(tx, v.id)) await base.remove(tx, "variants", v.id);
        else await base.update(tx, "variants", v.id, { active: false });
    await touch(tx, productId);
    await audit(tx, actor, "variants.added", "product", productId, { made, combinations });
    return { id: productId, ok: true };
  });
}
export function removeVariant(actor: Actor, productId: string, variantId: string) {
  requireRole(actor, "sales", "procurement");
  return write(actor, async (tx) => {
    const v = await base.lock(tx, "variants", variantId, "Variant");
    if (v.product_id !== productId) throw notFound("Variant");
    if (!(await catalog.unused(tx, variantId)))
      throw conflict(
        `${v.sku} already has stock, prices or orders, so it is part of your records. Switch it off instead.`,
      );
    await base.remove(tx, "variants", variantId);
    await touch(tx, productId);
    await audit(tx, actor, "variant.removed", "product", productId, { sku: v.sku });
    return { ok: true };
  });
}
export function saveVariants(actor: Actor, productId: string, { variants }: VariantRows) {
  requireRole(actor, "sales", "procurement", "warehouse");
  if (
    variants.some((v) =>
      ["price_minor", "sale_price_minor", "sale_from", "sale_to", "min_price_minor"].some((k) => k in v),
    )
  )
    requireRole(actor, "sales");
  return write(actor, async (tx) => {
    await base.lock(tx, "products", productId, "Product");
    for (const { id, price_minor, price_reason, ...values } of variants) {
      const before = await base.lock(tx, "variants", id, "Variant");
      if (before.product_id !== productId) throw notFound("Variant");
      const v = Object.keys(values).length ? await base.update(tx, "variants", id, values) : before;
      if (price_minor !== undefined && price_minor !== v.price_minor)
        await recordPrice(tx, actor, v, { price_minor, reason: price_reason ?? "" });
      const price = price_minor ?? v.price_minor;
      if (v.sale_price_minor !== null) {
        if (!price || v.sale_price_minor >= price)
          throw invalid(`The sale price of ${v.sku} must be lower than its regular price.`);
        if (v.min_price_minor && v.sale_price_minor < v.min_price_minor && !price_reason && values.sale_price_minor)
          throw invalid(`The sale price of ${v.sku} is below your lowest price. Write the reason, or raise it.`);
      }
      if (v.sale_from && v.sale_to && v.sale_to <= v.sale_from) throw invalid("The sale must end after it starts.");
      if (Object.keys(values).length)
        await audit(tx, actor, "variant.updated", "product", productId, {
          sku: v.sku,
          before: Object.fromEntries(Object.keys(values).map((k) => [k, before[k as keyof typeof before]])),
          after: values,
          reason: price_reason,
        });
    }
    await touch(tx, productId);
    await resync(tx, productId);
    return { id: productId, ok: true };
  });
}
export function saveImages(
  actor: Actor,
  productId: string,
  images: { document_id: string; alt: string; variant_id: string | null }[],
) {
  requireRole(actor, "sales", "procurement");
  return write(actor, async (tx) => {
    await base.lock(tx, "products", productId, "Product");
    const mine = new Set((await catalog.photos(tx, productId)).map((p) => p.document_id)),
      variants = new Set((await base.list(tx, "variants", { product_id: productId })).map((v) => v.id));
    for (const [sort, i] of images.entries()) {
      if (!mine.has(i.document_id) || (i.variant_id && !variants.has(i.variant_id))) throw notFound("Photo");
      await catalog.savePhoto(tx, { product_id: productId, sort, ...i });
    }
    await touch(tx, productId);
    await audit(tx, actor, "photos.arranged", "product", productId, { photos: images.length });
    return { id: productId, ok: true };
  });
}
/** Copies what describes the product. Never SKU, barcode, stock, orders, outside numbers or the published state. */
export async function duplicate(actor: Actor, id: string, name: string) {
  requireRole(actor, "sales", "procurement");
  const { row, photos } = await write(actor, async (tx) => {
    const p = await base.lock(tx, "products", id, "Product");
    const row = await base.insert(tx, "products", {
      ...Object.fromEntries(
        (
          [
            "description",
            "category",
            "category_id",
            "brand",
            "origin_country",
            "hs_code",
            "short_description",
            "details",
            "care_instructions",
            "unit",
            "length_mm",
            "width_mm",
            "height_mm",
            "video_url",
            "site_mode",
            "badge",
            "sold_out",
            "default_supplier_id",
          ] as const
        ).map((k) => [k, p[k]]),
      ),
      tags: words(p.tags),
      search_keywords: words(p.search_keywords),
      name,
      slug: await catalog.freeSlug(tx, "products", slugOf(name) || "product"),
      status: "draft",
    });
    const code = await codeOf(tx, row);
    for (const v of await base.list(tx, "variants", { product_id: id, active: true }, "sku")) {
      const options = Object.values(v.attributes as Record<string, string>);
      await base.insert(tx, "variants", {
        product_id: row.id,
        sku: await freeSku(tx, [code, ...options.map(short)].join("-")),
        title: v.title,
        attributes: v.attributes,
        weight_g: v.weight_g,
        reorder_level: v.reorder_level,
        reorder_quantity: v.reorder_quantity,
        packaging_cost_minor: v.packaging_cost_minor,
        safety_stock: v.safety_stock,
      });
    }
    await catalog.setProductCollections(tx, row.id, await catalog.productCollections(tx, id));
    await audit(tx, actor, "product.duplicated", "product", row.id, { from: id, name });
    return { row, photos: await catalog.photos(tx, id) };
  });
  // Files are copied outside the transaction. A photo that cannot be copied is left out and named in the checklist.
  for (const [sort, f] of photos.entries()) {
    const path = `internal/${crypto.randomUUID()}.${f.path.split(".").pop()}`;
    if (await copyFile(f.path, path, f.mime))
      await write(actor, async (tx) => {
        const doc = await base.insert(tx, "documents", {
          owner_type: "product",
          owner_id: row.id,
          kind: "photo",
          filename: f.filename,
          mime: f.mime,
          size_bytes: f.size_bytes,
          path,
          uploaded: true,
          uploaded_by: actor.userId,
        });
        await catalog.savePhoto(tx, { product_id: row.id, document_id: doc.id, sort, alt: f.alt, variant_id: null });
      });
  }
  return row;
}

export const photoPath = (productId: string, documentId: string) => `products/${productId}/${documentId}`;
/** What customers would see if the draft were published now. */
export async function snapshot(tx: Tx, p: Product): Promise<SiteVersion> {
  const variants = await base.list(tx, "variants", { product_id: p.id, active: true }, "sku"),
    photos = await catalog.photos(tx, p.id),
    fields = await catalog.fields(tx, "product"),
    shown = new Set(fields.filter((f) => f.show_on_site && !f.makes_variants).map((f) => f.key));
  return JSON.parse(
    JSON.stringify({
      slug: p.slug ?? "",
      name: siteName(p),
      short: p.short_description,
      description: p.description,
      category_id: p.category_id,
      brand: p.brand,
      origin: p.origin_country,
      care: p.care_instructions,
      unit: p.unit,
      video: p.video_url,
      details: Object.fromEntries(Object.entries(p.details as Values).filter(([k]) => shown.has(k))),
      tags: p.tags,
      keywords: p.search_keywords,
      badge: p.badge,
      featured: p.featured,
      mode: p.site_mode as SiteVersion["mode"],
      show_from: p.publish_at,
      sold_out: p.sold_out,
      sort: p.web_sort,
      images: photos.map((i) => ({
        path: photoPath(p.id, i.document_id),
        alt: i.alt || siteName(p),
        variant_id: i.variant_id,
        width: i.width,
        height: i.height,
      })),
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        options: v.attributes,
        price_minor: v.price_minor,
        sale_price_minor: v.sale_price_minor,
        sale_from: v.sale_from,
        sale_to: v.sale_to,
        weight_g: v.weight_g,
      })),
      related: await catalog.related(tx, p.id),
      meta_title: p.meta_title,
      meta_description: p.meta_description,
    } satisfies Record<keyof SiteVersion, unknown>),
  );
}
/** The same content, whatever the order of its keys. Photo sizes are only known after publishing. */
const print = (v: unknown): string =>
  JSON.stringify(v, (k, x) =>
    k === "width" || k === "height"
      ? undefined
      : x && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
        : x,
  );
export const differs = (a: SiteVersion, b: SiteVersion) => print(a) !== print(b);

export const STEPS = ["category", "details", "photos", "options", "price", "stock", "website", "review"] as const;
export type Step = (typeof STEPS)[number];
export type Check = {
  key: string;
  step: Step;
  field: string;
  severity: "blocker" | "warning" | "info";
  ok: boolean;
  /** Something is filled in, but it is wrong. */
  wrong: boolean;
  label: string;
  message: string;
};
export type StepState = "not_started" | "in_progress" | "completed" | "needs_attention" | "blocked" | "optional";
/** Pure: every rule of the checklist, from facts that were already read. */
export function checklist(f: {
  product: Pick<
    Product,
    | "name"
    | "description"
    | "category_id"
    | "slug"
    | "details"
    | "compliance_status"
    | "site_mode"
    | "meta_title"
    | "meta_description"
    | "short_description"
    | "status"
  >;
  category: { name: string; active: boolean } | null;
  fields: FieldDef[];
  photos: { alt: string }[];
  variants: { id: string; sku: string; price_minor: number | null; weight_g: number; free: number }[];
  checkout: { kind: Checkout; problem: string };
  published: boolean;
}) {
  const p = f.product,
    checks: Check[] = [];
  const add = (
    key: string,
    step: Step,
    field: string,
    label: string,
    ok: boolean,
    message: string,
    severity: Check["severity"] = "blocker",
    wrong = false,
  ) => checks.push({ key, step, field, label, ok, message: ok ? "" : message, severity, wrong: !ok && wrong });
  add(
    "category",
    "category",
    "category_id",
    "Category",
    Boolean(f.category?.active),
    f.category ? `${f.category.name} is switched off. Choose another category.` : "Choose a category.",
    "blocker",
    Boolean(f.category),
  );
  add("name", "details", "name", "Name", Boolean(p.name.trim()), "Enter the product name.");
  add("description", "details", "description", "Description", Boolean(p.description.trim()), "Write a description.");
  const answers = checkDetails(f.fields, p.details as Values, p.details as Values, true);
  for (const field of f.fields)
    if (field.active && field.required && !field.makes_variants) {
      const bad = answers.problems.find((x) => x.key === field.key);
      add(`details.${field.key}`, "details", `details.${field.key}`, field.label, !bad, bad?.message ?? "");
    }
  add(
    "compliance",
    "details",
    "compliance_status",
    "Import check",
    p.compliance_status === "cleared",
    p.compliance_status === "blocked"
      ? "You marked this product as not allowed. It cannot be published."
      : "Confirm that this product may be brought into the country and sold.",
    "blocker",
    p.compliance_status === "blocked",
  );
  add("photos", "photos", "photos", "Photos", f.photos.length > 0, "Add at least one photo.");
  const silent = f.photos.filter((x) => !x.alt).length;
  add(
    "photo_words",
    "photos",
    "photos",
    "Words for each photo",
    !silent,
    `${silent} ${silent === 1 ? "photo has" : "photos have"} no describing words. The product name is used instead.`,
    "warning",
  );
  add(
    "variants",
    "options",
    "variants",
    "What you sell",
    f.variants.length > 0,
    "Choose the colors or sizes you have, or say that there are no options.",
  );
  const each = (bad: typeof f.variants) => bad.map((v) => v.sku).join(", ");
  const unpriced = f.variants.filter((v) => !v.price_minor),
    light = f.variants.filter((v) => !v.weight_g),
    empty = f.variants.filter((v) => v.free <= 0);
  add(
    "prices",
    "price",
    unpriced[0] ? `price.${unpriced[0].id}` : "prices",
    "Prices",
    f.variants.length > 0 && !unpriced.length,
    unpriced.length ? `Set a price for ${each(unpriced)}.` : "Set a price after choosing the options.",
    p.site_mode === "coming_soon" ? "warning" : "blocker",
  );
  add(
    "weights",
    "options",
    light[0] ? `weight.${light[0].id}` : "variants",
    "Weight",
    f.variants.length > 0 && !light.length,
    light.length
      ? `Enter the weight of ${each(light)}. Shipping prices need it.`
      : "Enter a weight after choosing the options.",
  );
  add(
    "stock",
    "stock",
    "stock",
    "Stock",
    f.variants.length > 0 && !empty.length,
    f.variants.length === empty.length
      ? "Nothing is free to sell, so customers will see Sold out."
      : `${each(empty)} will show as sold out.`,
    "warning",
  );
  add("slug", "website", "slug", "Web address", Boolean(p.slug), "Choose a web address.");
  add(
    "checkout",
    "website",
    "site_mode",
    "A way to pay",
    p.site_mode === "coming_soon" || f.checkout.kind !== null,
    `${f.checkout.problem} You can publish as Coming Soon until then.`,
  );
  add(
    "search_text",
    "website",
    "meta_title",
    "Title and text for search engines",
    Boolean(p.meta_title && p.meta_description),
    "Empty, so the name and the short description are used.",
    "info",
  );

  const touched: Record<Step, boolean> = {
    category: Boolean(p.category_id),
    details: Boolean(p.description || p.short_description || Object.keys(p.details as object).length),
    photos: f.photos.length > 0,
    options: f.variants.length > 0,
    price: f.variants.some((v) => v.price_minor),
    stock: f.variants.some((v) => v.free > 0),
    website: Boolean(p.meta_title || p.meta_description) || f.published,
    review: f.published,
  };
  const blockers = checks.filter((c) => c.severity === "blocker" && !c.ok);
  const steps = STEPS.map((key): { key: Step; state: StepState; reason: string } => {
    const mine = checks.filter((c) => c.step === key && !c.ok),
      stops = mine.filter((c) => c.severity === "blocker");
    if (key === "options" && !p.category_id)
      return { key, state: "blocked", reason: "Choose a category first. It decides which options exist." };
    if ((key === "price" || key === "stock") && !f.variants.length)
      return { key, state: "blocked", reason: "Choose the options first. Each one has its own price and stock." };
    if (key === "review")
      return f.published
        ? { key, state: blockers.length ? "needs_attention" : "completed", reason: "" }
        : { key, state: blockers.length ? "not_started" : "in_progress", reason: "" };
    if (stops.length)
      return {
        key,
        state:
          f.published || stops.some((c) => c.wrong) ? "needs_attention" : touched[key] ? "in_progress" : "not_started",
        reason: stops[0]!.message,
      };
    if (key === "stock" && !touched.stock)
      return { key, state: "optional", reason: "You can add stock now, or later when goods arrive." };
    return { key, state: "completed", reason: "" };
  });
  return { checks, steps, blockers: blockers.length, orphans: answers.orphans };
}

/** Everything the steps and the review show, in one answer. */
export async function editor(actor: Actor, id: string) {
  requireStaff(actor);
  const d = await read(actor, (tx) => facts(tx, id));
  const urls = await photoLinks(d.photos.map((x) => x.path));
  return {
    ...d,
    guide: guide.product(actor, d),
    photos: d.photos.map(({ path, ...x }) => ({ ...x, url: urls[path] ?? null })),
  };
}
export async function facts(tx: Tx, id: string) {
  const product = await base.find(tx, "products", { id });
  if (!product) throw notFound("Product");
  const tree = await base.list(tx, "categories", {}, "sort"),
    all = await catalog.fields(tx, "product"),
    fields = fieldsOf(all, tree, product.category_id),
    photos = await catalog.photos(tx, id),
    rows = await base.list(tx, "variants", { product_id: id }, "created_at"),
    warehouse = await defaultWarehouse(tx).catch(() => null),
    levels = await base.list(tx, "variant_stock", { variant_id: rows.map((v) => v.id) }),
    live = await catalog.live(tx, "product", id),
    checkout = await checkoutKind(tx);
  const variants = [];
  for (const v of rows) {
    const s = levels.filter((l) => l.variant_id === v.id),
      home = s.find((l) => l.warehouse_id === warehouse?.id),
      cost = await stock.currentCost(tx, v.id);
    variants.push({
      ...v,
      on_hand: s.reduce((n, l) => n + l.on_hand, 0),
      reserved: s.reduce((n, l) => n + l.reserved, 0),
      free: Math.max(0, (home?.available ?? 0) - v.safety_stock),
      cost_minor: cost.cost === null ? null : Math.round(Number(cost.cost)),
      cost_final: cost.final,
      removable: await catalog.unused(tx, v.id),
    });
  }
  const category = tree.find((c) => c.id === product.category_id) ?? null;
  const review = checklist({
    product,
    category,
    fields,
    photos,
    variants: variants.filter((v) => v.active),
    checkout,
    published: product.web_status === "published",
  });
  const draft = await snapshot(tx, product);
  const changed = live ? differs(draft, live.data as SiteVersion) : true;
  return {
    product,
    crumbs: lineage(tree, product.category_id)
      .reverse()
      .map((c) => ({ id: c.id, name: c.name })),
    field_ids: fields.map((f) => f.id),
    variants,
    photos,
    collection_ids: await catalog.productCollections(tx, id),
    related_ids: await catalog.related(tx, id),
    review: { ...review, checkout: checkout.kind, checkout_problem: checkout.problem },
    live: live && { version: live.version, published_at: live.published_at, slug: (live.data as SiteVersion).slug },
    changed,
    changes: live && changed ? changesBetween(live.data as SiteVersion, draft, all) : [],
  };
}
const NAMES: Partial<Record<keyof SiteVersion, string>> = {
  slug: "Web address",
  name: "Name",
  short: "Short description",
  description: "Description",
  category_id: "Category",
  brand: "Brand",
  origin: "Origin",
  care: "Care",
  unit: "Unit",
  video: "Video",
  tags: "Tags",
  keywords: "Search words",
  badge: "Badge",
  featured: "Featured",
  mode: "Sell or Coming Soon",
  show_from: "Show from",
  sold_out: "When sold out",
  sort: "Place in lists",
  images: "Photos",
  variants: "Options and prices",
  related: "Related products",
  meta_title: "Search title",
  meta_description: "Search text",
};
/** What differs from the published version, in words. */
function changesBetween(before: SiteVersion, after: SiteVersion, fields: FieldDef[]) {
  const list = (Object.keys(NAMES) as (keyof SiteVersion)[])
    .filter((k) => print(before[k]) !== print(after[k]))
    .map((k) => {
      const show = (v: unknown) => (typeof v === "string" && v.length <= 80 ? v : "");
      return { label: NAMES[k]!, before: show(before[k]), after: show(after[k]) };
    });
  for (const key of new Set([...Object.keys(before.details), ...Object.keys(after.details)])) {
    if (print(before.details[key]) === print(after.details[key])) continue;
    const f = fields.find((x) => x.key === key);
    const show = (v: SiteVersion["details"][string] | undefined) => (f ? showValue(f, v) : String(v ?? ""));
    list.push({ label: f?.label ?? key, before: show(before.details[key]), after: show(after.details[key]) });
  }
  return list;
}
/** Shopify and the parcel slip need words, not keys: { Color: "Red" }. */
export const optionWords = (options: Record<string, string>, fields: FieldDef[]) =>
  Object.fromEntries(
    Object.entries(options).map(([k, v]) => {
      const f = fields.find((x) => x.key === k);
      return [f?.label ?? k, choiceLabel(f, v)];
    }),
  );
