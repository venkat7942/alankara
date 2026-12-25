import sharp from "sharp";
import type { SiteVersion } from "@alankara/shared/dto/site";
import { putPublic, readFile, removePublic } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import * as catalog from "@/repositories/catalog";
import { read, write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { AppError, conflict, notFound } from "@/utilities/errors";
import { audit, queue, requireRole, requireStaff } from "./common";
import { checkoutKind, differs, facts, photoPath, snapshot } from "./products";

/** Widths of the public copies. The website picks the smallest one that is sharp enough. */
export const SIZES = [480, 960, 1600] as const;
export const copies = (path: string) => SIZES.map((w) => `${path}-${w}.webp`);

/** Smaller public copies, turned upright and without the camera's hidden data. The original stays private. */
async function publicCopies(productId: string, photos: catalog.Photo[]) {
  const made: catalog.Photo[] = [];
  for (const p of photos.filter((x) => !x.public_path)) {
    const original = await readFile(p.path);
    if (!original) throw conflict(`The photo ${p.filename} could not be read. Upload it again.`);
    const path = photoPath(productId, p.document_id);
    let size = { width: 0, height: 0 };
    for (const [n, name] of copies(path).entries()) {
      const out = await sharp(original)
        .rotate()
        .resize({ width: SIZES[n], withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true })
        .catch(() => {
          throw conflict(`The photo ${p.filename} is not a picture this app can read. Use JPG, PNG or WebP.`);
        });
      await putPublic(name, out.data);
      size = { width: out.info.width, height: out.info.height };
    }
    made.push({ ...p, public_path: path, ...size });
  }
  return made;
}
/** Queues the copy in Shopify, when there is one to keep in step or one to make. */
async function toShopify(tx: Tx, productId: string) {
  const linked = await base.find(tx, "integration_mappings", {
    provider: "shopify",
    entity: "product",
    internal_id: productId,
  });
  if (!linked && (await checkoutKind(tx)).kind !== "shopify") return;
  if (
    !(await base.find(tx, "outbox", {
      type: "product.publish",
      status: "pending",
      payload: { product_id: productId },
    }))
  )
    await queue(tx, "shopify", "product.publish", `product:${productId}:${crypto.randomUUID()}`, {
      product_id: productId,
    });
}
/**
 * Approves the draft and makes it what customers see. The history keeps both events. Without `mode` it publishes the
 * changes of a product that is already on the website.
 */
export async function publish(actor: Actor, id: string, input: { mode?: "sell" | "coming_soon"; note: string }) {
  requireRole(actor, "sales");
  const photos = await read(actor, async (tx) => {
    const p = await base.find(tx, "products", { id });
    if (!p) throw notFound("Product");
    if (!input.mode && p.web_status !== "published") throw conflict("This product is not on the website yet.");
    return catalog.photos(tx, id);
  });
  const made = await publicCopies(id, photos);
  return write(actor, async (tx) => {
    let p = await base.lock(tx, "products", id, "Product");
    if (input.mode && input.mode !== p.site_mode) p = await base.update(tx, "products", id, { site_mode: input.mode });
    for (const m of made) await catalog.savePublicCopy(tx, id, m);
    const f = await facts(tx, id);
    const open = f.review.checks.filter((c) => c.severity === "blocker" && !c.ok);
    if (open.length)
      throw new AppError(
        422,
        "not_ready",
        open.length === 1 ? open[0]!.message : `${open.length} things are missing. ${open[0]!.message}`,
        open.map((c) => ({ path: c.field, message: c.message, step: c.step })),
      );
    if (f.photos.some((x) => !x.public_path)) throw conflict("A photo was added a moment ago. Publish again.");
    const live = await catalog.live(tx, "product", id),
      data = await snapshot(tx, p),
      now = new Date(),
      from = p.publish_at && p.publish_at > now ? p.publish_at : null;
    if (live && p.web_status === "published" && !differs(live.data as SiteVersion, data))
      return { id, ok: true, repeated: true };
    await audit(tx, actor, "product.approved", "product", id, { note: input.note, mode: p.site_mode });
    const version = await catalog.publish(tx, "product", id, data, actor.userId, input.note);
    const old = live && (live.data as SiteVersion).slug;
    if (old && old !== data.slug) await catalog.redirect(tx, `/products/${old}`, `/products/${data.slug}`);
    await base.update(tx, "products", id, {
      status: "active",
      web_status: "published",
      approved_by: actor.userId,
      approved_at: now,
      published_at: p.web_status === "published" && p.published_at ? p.published_at : (from ?? now),
    });
    await audit(tx, actor, "product.website_published", "product", id, {
      version,
      mode: p.site_mode,
      visible_from: from,
      note: input.note,
    });
    await toShopify(tx, id);
    return { id, ok: true, number: String(version), status: "published" };
  });
}
/** Takes the product off the website. Its public photo copies go too; the originals stay in private storage. */
export async function unpublish(actor: Actor, id: string, note: string, archive = false) {
  requireRole(actor, "sales");
  const paths = await write(actor, async (tx) => {
    const p = await base.lock(tx, "products", id, "Product");
    if (!archive && p.web_status !== "published") throw conflict("This product is not on the website.");
    if (archive && p.status === "archived") throw conflict("This product is already archived.");
    if (p.web_status === "published") await base.update(tx, "products", id, { web_status: "unpublished" });
    if (archive) await base.update(tx, "products", id, { status: "archived" });
    await audit(tx, actor, archive ? "product.archived" : "product.website_unpublished", "product", id, { note });
    if (await base.find(tx, "integration_mappings", { provider: "shopify", entity: "product", internal_id: id }))
      await toShopify(tx, id);
    const live = await catalog.live(tx, "product", id);
    return [
      ...new Set([
        ...(await catalog.forgetPublicCopies(tx, id)),
        ...((live?.data as SiteVersion | undefined)?.images.map((i) => i.path) ?? []),
      ]),
    ];
  });
  await removePublic(paths.flatMap(copies));
  return { id, ok: true, status: archive ? "archived" : "unpublished" };
}
export function unarchive(actor: Actor, id: string) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const p = await base.lock(tx, "products", id, "Product");
    if (p.status !== "archived") throw conflict("This product is not archived.");
    await base.update(tx, "products", id, { status: "draft" });
    await audit(tx, actor, "product.unarchived", "product", id);
    return { id, ok: true, status: "draft" };
  });
}
export const versions = (actor: Actor, id: string) => {
  requireStaff(actor);
  return read({ ...actor, system: true }, (tx) => catalog.versions(tx, "product", id));
};
/**
 * Puts an earlier version back into the draft, or the live one, which discards the changes. Customers see it after
 * Publish Changes, so a version from last year is checked against today's rules first.
 */
export function restore(actor: Actor, id: string, version: number | "live") {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const p = await base.lock(tx, "products", id, "Product"),
      row =
        version === "live"
          ? await catalog.live(tx, "product", id)
          : await base.find(tx, "publications", { entity_type: "product", entity_id: id, version });
    if (!row) throw notFound("That version");
    const d = row.data as SiteVersion;
    const list = (v: string[]) => `{${v.map((w) => JSON.stringify(w)).join(",")}}` as unknown as string[];
    const category = d.category_id ? await base.find(tx, "categories", { id: d.category_id }) : null;
    await base.update(tx, "products", id, {
      slug: await catalog.freeSlug(tx, "products", d.slug, id),
      display_name: d.name === p.name ? "" : d.name,
      short_description: d.short,
      description: d.description,
      category_id: category?.id ?? p.category_id,
      category: category?.name ?? p.category,
      brand: d.brand,
      origin_country: d.origin,
      care_instructions: d.care,
      unit: d.unit,
      video_url: d.video,
      // Answers that were never on the website are kept as they are now.
      details: { ...(await hiddenDetails(tx, p)), ...d.details },
      tags: list(d.tags),
      search_keywords: list(d.keywords),
      badge: d.badge,
      featured: d.featured,
      site_mode: d.mode,
      meta_title: d.meta_title,
      meta_description: d.meta_description,
      updated_at: version === "live" ? row.published_at : new Date(),
    });
    for (const v of await base.list(tx, "variants", { product_id: id })) {
      const then = d.variants.find((x) => x.id === v.id);
      await base.update(
        tx,
        "variants",
        v.id,
        then
          ? {
              active: true,
              title: then.title,
              attributes: then.options,
              price_minor: then.price_minor,
              sale_price_minor: then.sale_price_minor,
              sale_from: then.sale_from,
              sale_to: then.sale_to,
              weight_g: then.weight_g,
            }
          : { active: false },
      );
      if (then && then.price_minor && then.price_minor !== v.price_minor)
        await base.insert(tx, "price_history", {
          variant_id: v.id,
          price_minor: then.price_minor,
          currency: v.price_currency,
          inputs: {},
          reason: `Restored from version ${row.version}`,
          set_by: actor.userId,
        });
    }
    const photos = await catalog.photos(tx, id);
    let missing = d.images.length;
    for (const [sort, i] of d.images.entries()) {
      const photo = photos.find((x) => i.path.endsWith(x.document_id));
      if (!photo) continue;
      missing--;
      await catalog.savePhoto(tx, {
        product_id: id,
        document_id: photo.document_id,
        sort,
        alt: i.alt === d.name ? "" : i.alt,
        variant_id: i.variant_id,
      });
    }
    await catalog.setRelated(tx, id, d.related);
    await audit(
      tx,
      actor,
      version === "live" ? "product.changes_discarded" : "product.version_restored",
      "product",
      id,
      {
        version: row.version,
        photos_missing: missing,
      },
    );
    return { id, ok: true, number: String(row.version) };
  });
}
async function hiddenDetails(tx: Tx, p: base.Row<"products">) {
  const shown = new Set((await catalog.fields(tx, "product")).filter((f) => f.show_on_site).map((f) => f.key));
  return Object.fromEntries(Object.entries(p.details as object).filter(([k]) => !shown.has(k)));
}
