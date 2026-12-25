import type { FieldDef } from "@alankara/shared/utilities/fields";
import type { Row } from "./base";
import type { Tx } from "./db";

export type FieldRow = FieldDef & {
  entity: string;
  all_categories: boolean;
  show_as_filter: boolean;
  show_on_site: boolean;
  show_in_list: boolean;
  categories: { category_id: string; required: boolean }[];
};
export const fields = async (tx: Tx, entity: string) => [
  ...(await tx<FieldRow[]>`select f.*,
    coalesce((select json_agg(json_build_object('id', c.id, 'value', c.value, 'label', c.label, 'group_value', c.group_value, 'swatch', c.swatch, 'active', c.active) order by c.sort, c.label) from field_choices c where c.field_id = f.id), '[]') as choices,
    coalesce((select json_agg(json_build_object('category_id', x.category_id, 'required', x.required)) from category_fields x where x.field_id = f.id), '[]') as categories
    from fields f where f.entity = ${entity} order by f.sort, f.label`),
];
/** How many records hold an answer to this field, so switching it off is an informed choice. */
export async function fieldUse(tx: Tx, entity: string, key: string) {
  const table = {
    product: "products",
    supplier: "suppliers",
    purchase_order: "purchase_orders",
    shipment: "shipments",
  }[entity]!;
  const [row] = await tx<{ n: number }[]>`select count(*)::int as n from ${tx(table)} where details ? ${key}`;
  return row!.n;
}
export async function reorder(tx: Tx, table: "fields" | "field_choices" | "categories" | "collections", ids: string[]) {
  await tx`update ${tx(table)} t set sort = x.n from unnest(${ids}::uuid[]) with ordinality x(id, n) where t.id = x.id`;
}
export async function setFieldCategories(tx: Tx, fieldId: string, rows: { category_id: string; required: boolean }[]) {
  await tx`delete from category_fields where field_id = ${fieldId}`;
  for (const r of rows)
    await tx`insert into category_fields (category_id, field_id, required) values (${r.category_id}, ${fieldId}, ${r.required})`;
}
export async function saveLayout(tx: Tx, entity: string, kind: string, config: object) {
  await tx`insert into layouts (entity, kind, config) values (${entity}, ${kind}, ${tx.json(config as never)})
    on conflict (entity, kind) do update set config = excluded.config, updated_at = now()`;
}
export async function saveStatusLabel(tx: Tx, v: { entity: string; status: string; label: string; tone: string }) {
  await tx`insert into status_labels ${tx(v)} on conflict (entity, status) do update set label = excluded.label, tone = excluded.tone`;
}
export async function dropStatusLabel(tx: Tx, entity: string, status: string) {
  await tx`delete from status_labels where entity = ${entity} and status = ${status}`;
}
/** Every status the database knows for each kind of record. */
export const statuses = async (tx: Tx) => [
  ...(await tx<
    { entity: string; status: string }[]
  >`select distinct entity, to_status as status from app.state_transitions order by 1, 2`),
];
export const categories = async (tx: Tx) => [
  ...(await tx<(Row<"categories"> & { products: number })[]>`select c.*,
    (select count(*)::int from products p where p.category_id = c.id and p.status <> 'archived') as products
    from categories c order by c.sort, c.name`),
];
export const collections = async (tx: Tx) => [
  ...(await tx<(Row<"collections"> & { products: number })[]>`select c.*,
    (select count(*)::int from collection_products x where x.collection_id = c.id) as products from collections c order by c.sort, c.name`),
];
export async function setCollectionProducts(tx: Tx, collectionId: string, ids: string[]) {
  await tx`delete from collection_products where collection_id = ${collectionId}`;
  if (ids.length)
    await tx`insert into collection_products (collection_id, product_id, sort) select ${collectionId}, id, n from unnest(${ids}::uuid[]) with ordinality x(id, n)`;
}
export async function setProductCollections(tx: Tx, productId: string, ids: string[]) {
  await tx`delete from collection_products where product_id = ${productId} and not collection_id = any(${ids}::uuid[])`;
  if (ids.length)
    await tx`insert into collection_products (collection_id, product_id, sort) select id, ${productId}, 999 from unnest(${ids}::uuid[]) id on conflict do nothing`;
}
export const productCollections = async (tx: Tx, productId: string) =>
  (
    await tx<{ collection_id: string }[]>`select collection_id from collection_products where product_id = ${productId}`
  ).map((r) => r.collection_id);
export async function setRelated(tx: Tx, productId: string, ids: string[]) {
  await tx`delete from related_products where product_id = ${productId} and kind = 'related'`;
  if (ids.length)
    await tx`insert into related_products (product_id, related_id, kind, sort) select ${productId}, id, 'related', n from unnest(${ids}::uuid[]) with ordinality x(id, n)`;
}
export const related = async (tx: Tx, productId: string) =>
  (
    await tx<
      { related_id: string }[]
    >`select related_id from related_products where product_id = ${productId} and kind = 'related' order by sort`
  ).map((r) => r.related_id);

export type Photo = {
  document_id: string;
  path: string;
  mime: string;
  size_bytes: number;
  filename: string;
  alt: string;
  sort: number;
  variant_id: string | null;
  public_path: string;
  width: number;
  height: number;
};
/** The photos of a product in their order. A photo nobody has described or moved yet has no row of its own. */
export const photos = async (tx: Tx, productId: string) => [
  ...(await tx<
    Photo[]
  >`select d.id as document_id, d.path, d.mime, d.size_bytes, d.filename, coalesce(i.alt, '') as alt, coalesce(i.sort, 1000 + d.sort) as sort, i.variant_id, coalesce(i.public_path, '') as public_path, coalesce(i.width, 0) as width, coalesce(i.height, 0) as height
    from documents d left join product_images i on i.document_id = d.id
    where d.owner_type = 'product' and d.owner_id = ${productId} and d.kind = 'photo' and d.uploaded order by 7, d.created_at, d.id`),
];
export async function savePhoto(
  tx: Tx,
  v: { product_id: string; document_id: string; sort: number; alt: string; variant_id: string | null },
) {
  await tx`insert into product_images ${tx(v)} on conflict (document_id) do update set sort = excluded.sort, alt = excluded.alt, variant_id = excluded.variant_id`;
}
export async function savePublicCopy(tx: Tx, productId: string, p: Photo) {
  await tx`insert into product_images (product_id, document_id, sort, alt, public_path, width, height) values (${productId}, ${p.document_id}, ${p.sort}, ${p.alt}, ${p.public_path}, ${p.width}, ${p.height})
    on conflict (document_id) do update set public_path = excluded.public_path, width = excluded.width, height = excluded.height`;
}
export async function forgetPublicCopies(tx: Tx, productId: string) {
  const rows = await tx<
    { public_path: string }[]
  >`select public_path from product_images where product_id = ${productId} and public_path <> ''`;
  await tx`update product_images set public_path = '' where product_id = ${productId}`;
  return rows.map((r) => r.public_path);
}
export async function dropPhoto(tx: Tx, documentId: string) {
  const [row] = await tx<
    { public_path: string }[]
  >`delete from product_images where document_id = ${documentId} returning public_path`;
  return row?.public_path || null;
}

export async function live(tx: Tx, type: "product" | "site", id: string) {
  const [row] = await tx<
    Row<"publications">[]
  >`select * from publications where entity_type = ${type} and entity_id = ${id} and live`;
  return row ?? null;
}
export const versions = async (tx: Tx, type: "product" | "site", id: string) => [
  ...(await tx<
    { version: number; live: boolean; note: string; published_at: Date; published_by: string | null }[]
  >`select p.version, p.live, p.note, p.published_at, coalesce(u.full_name, '') as published_by from publications p left join profiles u on u.user_id = p.published_by
    where p.entity_type = ${type} and p.entity_id = ${id} order by p.version desc limit 100`),
];
/** Adds a version and makes it the one customers see. */
export async function publish(
  tx: Tx,
  type: "product" | "site",
  id: string,
  data: object,
  by: string | null,
  note: string,
) {
  await tx`select pg_advisory_xact_lock(hashtextextended(${`publish:${type}:${id}`}, 0))`;
  await tx`update publications set live = false where entity_type = ${type} and entity_id = ${id} and live`;
  const [row] = await tx<
    { version: number }[]
  >`insert into publications (entity_type, entity_id, version, data, published_by, note)
    select ${type}, ${id}, coalesce(max(version), 0) + 1, ${tx.json(data as never)}, ${by}, ${note} from publications where entity_type = ${type} and entity_id = ${id} returning version`;
  return row!.version;
}
export async function redirect(tx: Tx, from: string, to: string) {
  await tx`delete from url_redirects where old_path = ${to}`;
  await tx`update url_redirects set new_path = ${to} where new_path = ${from}`;
  await tx`insert into url_redirects (old_path, new_path) values (${from}, ${to}) on conflict (old_path) do update set new_path = excluded.new_path`;
}
/** A web address that nothing else uses, in a draft or on the website: silk-saree, then silk-saree-2. */
export async function freeSlug(tx: Tx, table: "products" | "categories" | "collections", wanted: string, id?: string) {
  const rows = await tx<
    { slug: string }[]
  >`select slug from ${tx(table)} where slug like ${`${wanted}%`} ${id ? tx`and id <> ${id}` : tx``}
    ${table === "products" ? tx`union select b.data ->> 'slug' from publications b join products p on p.id::text = b.entity_id where b.entity_type = 'product' and b.live and p.web_status = 'published' and b.data ->> 'slug' like ${`${wanted}%`} ${id ? tx`and p.id <> ${id}` : tx``}` : tx``}`;
  const used = new Set(rows.map((r) => r.slug));
  if (!used.has(wanted)) return wanted;
  for (let n = 2; ; n++) if (!used.has(`${wanted}-${n}`)) return `${wanted}-${n}`;
}
export const orderCount = async (tx: Tx, variantIds: string[]) => {
  const [row] = await tx<
    { n: number }[]
  >`select count(distinct order_id)::int as n from order_lines where variant_id = any(${variantIds})`;
  return row!.n;
};
/** True when nothing in the business refers to the variant yet, so it may disappear. */
export async function unused(tx: Tx, variantId: string) {
  const [row] = await tx<
    { used: boolean }[]
  >`select exists (select 1 from lots where variant_id = ${variantId}) or exists (select 1 from po_lines where variant_id = ${variantId}) or exists (select 1 from order_lines where variant_id = ${variantId})
      or exists (select 1 from supplier_products where variant_id = ${variantId}) or exists (select 1 from price_history where variant_id = ${variantId}) or exists (select 1 from requisitions where variant_id = ${variantId}) or exists (select 1 from integration_mappings where internal_id = ${variantId}) as used`;
  return !row!.used;
}
