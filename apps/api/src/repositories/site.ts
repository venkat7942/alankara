import type { SiteVersion } from "@alankara/shared/dto/site";
import type { FieldDef } from "@alankara/shared/utilities/fields";
import { notFound } from "@/utilities/errors";
import type { Row } from "./base";
import type { Tx } from "./db";

/** Reads of the public website. They run as the `storefront` role, which sees only the `site` views. */
export type SiteCategory = {
  id: string;
  parent_id: string | null;
  name: string;
  name_local: string;
  slug: string;
  description: string;
  image_path: string;
  featured: boolean;
};
export type SiteCollection = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_path: string;
  kind: "manual" | "rule";
  rule: Record<string, never>;
  featured: boolean;
};
export async function everything(tx: Tx) {
  const products = await tx<
    {
      id: string;
      data: SiteVersion;
      published_at: Date | null;
      featured: boolean;
      web_sort: number;
      sold_out: "default" | "show" | "hide";
    }[]
  >`select id, data, published_at, featured, web_sort, sold_out from site.products`;
  const stock = await tx<{ variant_id: string; free: number; active: boolean }[]>`select * from site.stock`;
  const sellable = await tx<{ variant_id: string }[]>`select variant_id from site.sellable`;
  const categories = await tx<SiteCategory[]>`select * from site.categories order by sort, name`;
  const collections = await tx<SiteCollection[]>`select * from site.collections order by sort, name`;
  const members = await tx<
    { collection_id: string; product_id: string; sort: number }[]
  >`select collection_id, product_id, sort from site.collection_products order by sort`;
  const fields = await tx<
    (FieldDef & { show_as_filter: boolean })[]
  >`select f.*, coalesce((select json_agg(json_build_object('value', c.value, 'label', c.label, 'group_value', c.group_value, 'swatch', c.swatch, 'active', true) order by c.sort) from site.field_choices c where c.field_id = f.id), '[]') as choices from site.fields f order by sort`;
  return { products, stock, sellable, categories, collections, members, fields };
}
export async function shop(tx: Tx) {
  const [row] = await tx<
    {
      name: string;
      email: string;
      phone: string;
      is_demo: boolean;
      low_stock_at: number | null;
      exact_stock: boolean | null;
      sold_out: "show" | "hide" | null;
      return_days: number | null;
    }[]
  >`select * from site.shop`;
  return row!;
}
export const content = async (tx: Tx) =>
  new Map(
    (await tx<{ key: string; data: Record<string, never>; published_at: Date }[]>`select * from site.content`).map(
      (r) => [r.key, r],
    ),
  );
export async function movedTo(tx: Tx, path: string) {
  const [row] = await tx<{ new_path: string }[]>`select new_path from site.redirects where old_path = ${path}`;
  return row?.new_path ?? null;
}

/** For the Website Manager, as staff: what is live now, and the drafts. */
export const published = async (tx: Tx) => [
  ...(await tx<Row<"publications">[]>`select * from publications where entity_type = 'site' and live`),
];
export async function lockPart(tx: Tx, key: string) {
  const [row] = await tx<Row<"site_content">[]>`select * from site_content where key = ${key} for update`;
  if (!row) throw notFound("That part of the website");
  return row;
}
export async function saveDraft(tx: Tx, key: string, data: object) {
  const [row] = await tx<
    Row<"site_content">[]
  >`update site_content set draft = ${tx.json(data as never)}, updated_at = now() where key = ${key} returning *`;
  return row!.draft;
}
/** Every address of the website that a link may use, published or about to be. */
export async function addresses(tx: Tx) {
  const rows = await tx<{ path: string }[]>`
    select '/shop/' || slug as path from categories where active and show_on_site
    union all select '/collections/' || slug from collections where show_on_site
    union all select '/products/' || slug from products where web_status = 'published' and status = 'active'
    union all select '/pages/' || key from site_content where kind = 'page'`;
  return new Set(rows.map((r) => r.path));
}
