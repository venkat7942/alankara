import type { Row } from "./base";
import type { Tx } from "./db";
import { timezone } from "@alankara/shared/utilities/dates";
import type { Work } from "@alankara/shared/utilities/work";

const PAGE = 50;
export type Page = { search?: string; status?: string[]; page?: number; id?: string | null; needs?: string | null };
/**
 * Work that waits for you, one condition for each kind. The lists filter with it and the dashboard counts with it.
 * The words are in `packages/shared/src/utilities/work.ts`. Payments due are worked out by the service.
 */
const NEEDS: Record<Work["list"], Record<string, string>> = {
  orders: {
    cancel: "o.cancel_requested_at is not null and o.status not in ('shipped','delivered','closed','cancelled')",
    problem: "o.exception <> '' and o.status not in ('cancelled','closed')",
    pick: "o.status = 'payment_confirmed' and o.cancel_requested_at is null",
    pack: "o.status in ('picking','packing') and o.cancel_requested_at is null",
    ship: "o.status = 'ready_to_ship' and o.cancel_requested_at is null",
    return:
      "exists (select 1 from customer_returns r where r.order_id = o.id and r.status in ('requested','received','inspected'))",
  },
  shipments: {
    receive: "h.status = 'delivered'",
    cost: "h.status = 'inspected' and not exists (select 1 from landed_cost_runs r where r.shipment_id = h.id and r.status = 'final')",
  },
  bills: {
    settle: "b.status = 'on_hold'",
    approve: "b.status = 'matched'",
    pay: "b.status in ('approved','partially_paid') and b.due_date <= current_date + 7",
  },
  purchase_orders: {
    approve: "o.status = 'draft'",
    send: "o.status = 'approved'",
    ship: "o.status = 'ready_to_ship' and not exists (select 1 from shipment_lines l join shipments h on h.id = l.shipment_id join po_lines p on p.id = l.po_line_id where p.purchase_order_id = o.id and h.status <> 'cancelled')",
    dispute: "exists (select 1 from supplier_disputes d where d.purchase_order_id = o.id and d.status = 'open')",
  },
  suppliers: { review: "s.status = 'under_review'" },
  proposals: { review: "x.status in ('submitted','negotiating')" },
  products: {
    price: "p.status <> 'archived' and p.skus is not null and p.unpriced",
    photo: "p.status <> 'archived' and p.photo is null",
    publish: "p.status <> 'archived' and p.web_status = 'draft'",
    changed: "p.status <> 'archived' and p.web_status = 'published' and p.edited",
    low: "p.status <> 'archived' and p.skus is not null and p.low and p.stocked",
  },
};
export const hasNeed = (list: Work["list"], needs: string) => Object.hasOwn(NEEDS[list], needs);
const need = (tx: Tx, list: Work["list"], p: Page) =>
  p.needs && hasNeed(list, p.needs) ? tx`and ${tx.unsafe(NEEDS[list][p.needs]!)}` : tx``;
/** How many records each kind of work has. */
export async function workCounts(tx: Tx): Promise<Record<string, number>> {
  const from = {
      orders: tx`orders o`,
      shipments: tx`shipments h`,
      bills: tx`supplier_bills b`,
      purchase_orders: tx`purchase_orders o`,
      suppliers: tx`suppliers s`,
      proposals: tx`proposals x`,
      products: tx`(${productRows(tx, {})}) p`,
    },
    out: Record<string, number> = {};
  for (const list of Object.keys(NEEDS) as Work["list"][]) {
    const [row] = await tx`select ${Object.entries(NEEDS[list]).map(
      ([k, rule], i) => tx`${i ? tx`,` : tx``} count(*) filter (where ${tx.unsafe(rule)})::int as ${tx(k)}`,
    )} from ${from[list]}`;
    for (const [k, n] of Object.entries(row!)) out[`${list}.${k}`] = n as number;
  }
  return out;
}
const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
const paging = (tx: Tx, p: Page) => tx`limit ${PAGE + 1} offset ${Math.max(0, (p.page ?? 1) - 1) * PAGE}`;
export const split = <T>(rows: readonly T[]) => ({ rows: rows.slice(0, PAGE), more: rows.length > PAGE });

export const suppliers = async (tx: Tx, p: Page) =>
  split(
    await tx<
      (Row<"suppliers"> & { orders: number })[]
    >`select s.*, (select count(*)::int from purchase_orders o where o.supplier_id = s.id) as orders from suppliers s where true ${p.status?.length ? tx`and status = any(${p.status})` : tx``} ${p.search ? tx`and (name ilike ${like(p.search)} or email ilike ${like(p.search)})` : tx``} ${need(tx, "suppliers", p)} order by created_at desc, id ${paging(tx, p)}`,
  );
export const proposals = async (tx: Tx, p: Page & { supplier?: string | null }) =>
  split(
    await tx<
      (Row<"proposals"> & { supplier_name: string; photo: string | null })[]
    >`select x.*, s.name as supplier_name, (select path from documents d where d.owner_id in (x.id, x.product_id) and d.kind = 'photo' and d.uploaded order by sort, created_at limit 1) as photo from proposals x join suppliers s on s.id = x.supplier_id where true ${p.status?.length ? tx`and x.status = any(${p.status})` : tx``} ${p.supplier ? tx`and x.supplier_id = ${p.supplier}` : tx``} ${p.search ? tx`and (x.name ilike ${like(p.search)} or x.category ilike ${like(p.search)})` : tx``} ${need(tx, "proposals", p)} order by x.updated_at desc, x.id ${paging(tx, p)}`,
  );
/** The same kind of product from other suppliers, cheapest first in dollars. */
export const comparable = async (tx: Tx, id: string) => [
  ...(await tx<
    {
      id: string;
      name: string;
      supplier_name: string;
      status: string;
      currency: string;
      unit_cost_minor: number;
      usd: number | null;
      moq: number;
      lead_time_days: number;
    }[]
  >`select o.id, o.name, s.name as supplier_name, o.status, o.currency, o.unit_cost_minor, o.moq, o.lead_time_days, round(o.unit_cost_minor * case when o.currency = 'USD' then 1 else (select usd_per_unit from exchange_rates r where r.currency = o.currency order by rate_date desc limit 1) end)::int8 as usd
  from proposals p join proposals o on o.category = p.category and o.id <> p.id and o.status not in ('draft','withdrawn','rejected') join suppliers s on s.id = o.supplier_id where p.id = ${id} and p.category <> '' order by usd nulls last limit 20`),
];
export const PRODUCT_SORTS = {
  newest: "p.created_at desc",
  name: "lower(p.name)",
  edited: "p.updated_at desc",
  stock: "available",
  price: "price_minor nulls last",
} as const;
export type ProductPage = Page & {
  category?: string | null;
  website?: string | null;
  stock?: string | null;
  supplier?: string | null;
  sort?: keyof typeof PRODUCT_SORTS;
};
/** The products with everything a list shows or filters by. */
const productRows = (
  tx: Tx,
  p: Omit<ProductPage, "needs">,
) => tx`with recursive under as (select id from categories where id = ${p.category ?? null}::uuid union select c.id from categories c join under u on c.parent_id = u.id)
  select * from (select p.id, p.name, p.category, p.status, p.compliance_status, p.web_status, p.site_mode, p.slug, p.created_at, p.updated_at, coalesce(p.updated_at > b.published_at, false) as edited,
  string_agg(distinct v.sku, ', ') as skus, coalesce(sum(s.on_hand), 0)::int as on_hand, coalesce(sum(s.available), 0)::int as available, bool_or(coalesce(s.available, 0) <= v.reorder_level) as low, bool_or(s.on_hand is not null) as stocked, min(v.price_minor)::int8 as price_minor, bool_or(v.price_minor is null) as unpriced,
  exists (select 1 from integration_mappings m where m.entity = 'product' and m.internal_id = p.id) as published, (select path from documents d left join product_images i on i.document_id = d.id where d.owner_id = p.id and d.owner_type = 'product' and d.kind = 'photo' and d.uploaded order by coalesce(i.sort, 1000 + d.sort), d.created_at limit 1) as photo
  from products p left join variants v on v.product_id = p.id and v.active left join (select variant_id, sum(on_hand) as on_hand, sum(available) as available from variant_stock group by 1) s on s.variant_id = v.id
  left join publications b on b.entity_type = 'product' and b.entity_id = p.id::text and b.live
  where true ${p.status?.length ? tx`and p.status = any(${p.status})` : tx``} ${p.category ? tx`and p.category_id in (select id from under)` : tx``}
  ${p.supplier ? tx`and (p.default_supplier_id = ${p.supplier} or exists (select 1 from supplier_products x join variants y on y.id = x.variant_id where y.product_id = p.id and x.supplier_id = ${p.supplier}))` : tx``}
  ${p.search ? tx`and (p.name ilike ${like(p.search)} or p.category ilike ${like(p.search)} or exists (select 1 from variants z where z.product_id = p.id and (z.sku ilike ${like(p.search)} or z.barcode = ${p.search})))` : tx``} group by p.id, b.published_at) p
  where true ${
    p.website === "changed"
      ? tx`and web_status = 'published' and edited`
      : p.website === "coming_soon"
        ? tx`and web_status = 'published' and site_mode = 'coming_soon'`
        : p.website
          ? tx`and web_status = ${p.website}`
          : tx``
  } ${p.stock === "out" ? tx`and available <= 0 and skus is not null` : p.stock === "low" ? tx`and low and available > 0` : tx``}`;
/** `website`: draft, published, coming_soon, changed or unpublished. `stock`: low or out. */
export const products = async (tx: Tx, p: ProductPage) =>
  split(
    await tx<
      {
        id: string;
        name: string;
        category: string;
        status: string;
        compliance_status: string;
        web_status: string;
        site_mode: string;
        edited: boolean;
        slug: string | null;
        skus: string;
        on_hand: number;
        available: number;
        low: boolean;
        price_minor: number | null;
        unpriced: boolean;
        published: boolean;
        photo: string | null;
        updated_at: Date;
      }[]
    >`${productRows(tx, p)} ${need(tx, "products", p)}
  order by ${tx.unsafe(PRODUCT_SORTS[p.sort ?? "newest"])}, p.id ${paging(tx, p)}`,
  );
export const variantOptions = async (tx: Tx) => [
  ...(await tx<
    { id: string; product_id: string; sku: string; label: string; weight_g: number }[]
  >`select v.id, v.product_id, v.sku, v.sku || ', ' || p.name || case when v.title = 'Default' then '' else ', ' || v.title end as label, v.weight_g from variants v join products p on p.id = v.product_id where v.active and p.status <> 'archived' order by p.name, v.sku limit 1000`),
];
export const supplierPrices = async (tx: Tx, where: { supplier?: string; product?: string }) => [
  ...(await tx<
    (Row<"supplier_products"> & {
      sku: string;
      name: string;
      supplier_name: string;
      title: string;
      usd: number | null;
    })[]
  >`select sp.*, v.sku, v.title, p.name, s.name as supplier_name, round(sp.unit_cost_minor * case when sp.currency = 'USD' then 1 else (select usd_per_unit from exchange_rates r where r.currency = sp.currency order by rate_date desc limit 1) end)::int8 as usd from supplier_products sp join variants v on v.id = sp.variant_id join products p on p.id = v.product_id join suppliers s on s.id = sp.supplier_id where true ${where.supplier ? tx`and sp.supplier_id = ${where.supplier}` : tx``} ${where.product ? tx`and v.product_id = ${where.product}` : tx``} order by p.name, usd nulls last`),
];
export const requests = async (tx: Tx, p: Page) =>
  split(
    await tx<
      (Row<"sourcing_requests"> & { quotes: number; invited: number })[]
    >`select r.*, (select count(*)::int from quotations q where q.request_id = r.id) as quotes, (select count(*)::int from sourcing_request_suppliers q where q.request_id = r.id) as invited from sourcing_requests r order by created_at desc, id ${paging(tx, p)}`,
  );
export const quotes = async (tx: Tx, requestId: string) => [
  ...(await tx<
    (Row<"quotations"> & { supplier_name: string; usd: number | null })[]
  >`select q.*, s.name as supplier_name, round(q.unit_cost_minor * case when q.currency = 'USD' then 1 else (select usd_per_unit from exchange_rates r where r.currency = q.currency order by rate_date desc limit 1) end)::int8 as usd from quotations q join suppliers s on s.id = q.supplier_id where request_id = ${requestId} order by usd nulls last`),
];
export const requisitions = async (tx: Tx, status?: string) => [
  ...(await tx<
    (Row<"requisitions"> & { sku: string; name: string })[]
  >`select r.*, v.sku, p.name from requisitions r join variants v on v.id = r.variant_id join products p on p.id = v.product_id ${status ? tx`where r.status = ${status}` : tx``} order by r.created_at desc limit 100`),
];
export const orders = async (
  tx: Tx,
  p: Page & {
    exception?: boolean;
    /** First and last day, in the business time zone. */ days?: [string, string] | null;
    /** Without cancelled orders. */ live?: boolean;
  },
) =>
  split(
    await tx<
      (Row<"orders"> & { customer: string; units: number; tracking: string })[]
    >`select o.*, coalesce(nullif(c.name, ''), c.email, '') as customer, (select coalesce(sum(quantity - cancelled), 0)::int from order_lines l where l.order_id = o.id) as units, coalesce((select string_agg(trim(f.carrier || ' ' || f.tracking_number), ', ' order by f.created_at) from fulfillments f where f.order_id = o.id and f.status in ('shipped','delivered')), '') as tracking from orders o left join customers c on c.id = o.customer_id where true ${p.status?.length ? tx`and o.status = any(${p.status})` : tx``} ${p.exception ? tx`and o.exception <> ''` : tx``} ${p.days ? tx`and (o.placed_at at time zone ${timezone()})::date between ${p.days[0]}::date and ${p.days[1]}::date` : tx``} ${p.live ? tx`and o.status <> 'cancelled'` : tx``} ${need(tx, "orders", p)}
  ${p.search ? tx`and (o.number ilike ${like(p.search)} or o.external_name ilike ${like(p.search)} or c.email ilike ${like(p.search)} or c.name ilike ${like(p.search)} or exists (select 1 from fulfillments f where f.order_id = o.id and f.tracking_number ilike ${like(p.search)}))` : tx``} order by o.placed_at desc, o.id ${paging(tx, p)}`,
  );
export const customers = async (tx: Tx, p: Page) =>
  split(
    await tx<
      (Row<"customers"> & { orders: number; spent: number })[]
    >`select c.*, count(o.id)::int as orders, coalesce(sum(o.paid_minor - o.refunded_minor), 0)::int8 as spent from customers c left join orders o on o.customer_id = c.id and o.status <> 'cancelled' where true ${p.id ? tx`and c.id = ${p.id}` : tx``} ${p.search ? tx`and (c.email ilike ${like(p.search)} or c.name ilike ${like(p.search)})` : tx``} group by c.id order by spent desc, c.id ${paging(tx, p)}`,
  );
export const orderLines = async (tx: Tx, orderId: string) => [
  ...(await tx<
    (Row<"order_lines"> & { product_id: string | null; held: number | null; wanted: number | null })[]
  >`select l.*, v.product_id, r.quantity as held, r.wanted from order_lines l left join variants v on v.id = l.variant_id left join reservations r on r.order_line_id = l.id where l.order_id = ${orderId} order by l.title, l.id`),
];
/** Which bin to walk to for each held unit, oldest stock first. */
export const pickList = async (tx: Tx, orderIds: string[]) => [
  ...(await tx<
    {
      order_number: string;
      sku: string;
      title: string;
      quantity: number;
      bins: string | null;
      barcode: string | null;
    }[]
  >`select o.number as order_number, l.sku, l.title, r.quantity, v.barcode, (select string_agg(trim(b.rack || ' ' || b.code) || ' (' || s.on_hand || ')', ', ' order by x.received_at) from lot_stock s join lots x on x.id = s.lot_id join bins b on b.id = s.bin_id where x.variant_id = l.variant_id and b.warehouse_id = o.warehouse_id and s.on_hand > 0) as bins
  from orders o join order_lines l on l.order_id = o.id join reservations r on r.order_line_id = l.id left join variants v on v.id = l.variant_id where o.id = any(${orderIds}) and r.quantity > 0 order by bins, l.sku`),
];
export const parcels = async (tx: Tx, orderId: string) => [
  ...(await tx<
    (Row<"fulfillments"> & { lines: { title: string; sku: string; quantity: number }[]; shopify_id: string | null })[]
  >`select f.*, (select jsonb_agg(jsonb_build_object('title', l.title, 'sku', l.sku, 'quantity', x.quantity)) from fulfillment_lines x join order_lines l on l.id = x.order_line_id where x.fulfillment_id = f.id) as lines, (select external_id from integration_mappings m where m.entity = 'fulfillment' and m.internal_id = f.id) as shopify_id from fulfillments f where order_id = ${orderId} order by created_at`),
];
export const returns = async (tx: Tx, orderId?: string) => [
  ...(await tx<
    (Row<"customer_returns"> & {
      order_number: string;
      warehouse_id: string;
      lines: { id: string; title: string; quantity: number; restocked: number; damaged: number }[];
    })[]
  >`select r.*, o.number as order_number, o.warehouse_id, (select jsonb_agg(jsonb_build_object('id', x.id, 'title', l.title, 'quantity', x.quantity, 'restocked', x.restocked, 'damaged', x.damaged)) from customer_return_lines x join order_lines l on l.id = x.order_line_id where x.return_id = r.id) as lines from customer_returns r join orders o on o.id = r.order_id where true ${orderId ? tx`and r.order_id = ${orderId}` : tx``} order by r.created_at desc limit 200`),
];
export const refunds = async (tx: Tx, orderId?: string) => [
  ...(await tx<
    (Row<"refunds"> & { order_number: string })[]
  >`select r.*, o.number as order_number from refunds r join orders o on o.id = r.order_id where true ${orderId ? tx`and r.order_id = ${orderId}` : tx``} order by r.created_at desc limit 200`),
];

export const purchaseOrders = async (tx: Tx, p: Page & { supplier?: string | null; ids?: string[] }) =>
  split(
    await tx<
      (Row<"purchase_orders"> & { supplier_name: string; units: number; accepted: number })[]
    >`select o.*, s.name as supplier_name, (select coalesce(sum(quantity), 0)::int from po_lines l where l.purchase_order_id = o.id) as units, (select coalesce(sum(accepted), 0)::int from po_lines l where l.purchase_order_id = o.id) as accepted from purchase_orders o join suppliers s on s.id = o.supplier_id where true ${p.status?.length ? tx`and o.status = any(${p.status})` : tx``} ${p.supplier ? tx`and o.supplier_id = ${p.supplier}` : tx``} ${p.search ? tx`and (o.number ilike ${like(p.search)} or s.name ilike ${like(p.search)})` : tx``} ${p.ids ? tx`and o.id = any(${p.ids}::uuid[])` : tx``} ${need(tx, "purchase_orders", p)} order by o.created_at desc, o.id ${paging(tx, p)}`,
  );
export const disputes = async (tx: Tx, p: Page & { supplier?: string; order?: string; shipment?: string }) =>
  split(
    await tx<
      (Row<"supplier_disputes"> & {
        supplier_name: string;
        order_number: string;
        description: string;
        credit_number: string | null;
        replacement_number: string | null;
      })[]
    >`select d.*, s.name as supplier_name, o.number as order_number, l.description, c.number as credit_number, r.number as replacement_number
      from supplier_disputes d join suppliers s on s.id = d.supplier_id join purchase_orders o on o.id = d.purchase_order_id join po_lines l on l.id = d.po_line_id left join supplier_credits c on c.id = d.credit_id left join purchase_orders r on r.id = d.replacement_order_id
      where true ${p.status?.length ? tx`and d.status = any(${p.status})` : tx``} ${p.supplier ? tx`and d.supplier_id = ${p.supplier}` : tx``} ${p.order ? tx`and d.purchase_order_id = ${p.order}` : tx``}
      ${p.shipment ? tx`and exists (select 1 from receipt_lines rl join receipts rc on rc.id = rl.receipt_id where rl.id = d.receipt_line_id and rc.shipment_id = ${p.shipment})` : tx``}
      ${p.search ? tx`and (d.number ilike ${like(p.search)} or s.name ilike ${like(p.search)} or o.number ilike ${like(p.search)} or l.description ilike ${like(p.search)})` : tx``} order by d.created_at desc, d.id ${paging(tx, p)}`,
  );
export const shippable = async (tx: Tx, supplierId?: string) => [
  ...(await tx<
    { id: string; number: string; purchase_order_id: string; supplier_id: string; description: string; left: number }[]
  >`select l.id, o.number, l.purchase_order_id, o.supplier_id, l.description, l.quantity - l.shipped as left from po_lines l join purchase_orders o on o.id = l.purchase_order_id where o.status in ('ready_to_ship','shipped','partially_received') and l.shipped < l.quantity ${supplierId ? tx`and o.supplier_id = ${supplierId}` : tx``} order by o.number, l.description`),
];
export const shipments = async (tx: Tx, p: Page & { supplier?: string | null }) =>
  split(
    await tx<
      (Row<"shipments"> & { supplier_name: string; units: number; orders: string })[]
    >`select h.*, s.name as supplier_name, (select coalesce(sum(quantity), 0)::int from shipment_lines l where l.shipment_id = h.id) as units, (select string_agg(distinct o.number, ', ') from shipment_lines l join po_lines pl on pl.id = l.po_line_id join purchase_orders o on o.id = pl.purchase_order_id where l.shipment_id = h.id) as orders from shipments h join suppliers s on s.id = h.supplier_id where true ${p.status?.length ? tx`and h.status = any(${p.status})` : tx``} ${p.supplier ? tx`and h.supplier_id = ${p.supplier}` : tx``} ${p.search ? tx`and (h.number ilike ${like(p.search)} or h.tracking_number ilike ${like(p.search)} or h.airway_bill ilike ${like(p.search)})` : tx``} ${need(tx, "shipments", p)} order by h.created_at desc, h.id ${paging(tx, p)}`,
  );
export const shipmentLines = async (tx: Tx, shipmentId: string) => [
  ...(await tx<
    (Row<"shipment_lines"> & {
      description: string;
      order_number: string;
      purchase_order_id: string;
      variant_id: string;
    })[]
  >`select l.*, p.description, p.variant_id, o.number as order_number, o.id as purchase_order_id from shipment_lines l join po_lines p on p.id = l.po_line_id join purchase_orders o on o.id = p.purchase_order_id where l.shipment_id = ${shipmentId} order by o.number, p.description`),
];
export const receiptLines = async (tx: Tx, where: { shipment?: string; order?: string }) => [
  ...(await tx<
    (Row<"receipt_lines"> & { number: string; description: string; created_at: Date })[]
  >`select l.*, r.number, r.created_at, p.description from receipt_lines l join receipts r on r.id = l.receipt_id join po_lines p on p.id = l.po_line_id where true ${where.shipment ? tx`and r.shipment_id = ${where.shipment}` : tx``} ${where.order ? tx`and p.purchase_order_id = ${where.order}` : tx``} order by r.created_at, p.description`),
];
export const bills = async (tx: Tx, p: Page & { supplier?: string | null; order?: string }) =>
  split(
    await tx<
      (Row<"supplier_bills"> & { supplier_name: string; order_number: string })[]
    >`select b.*, s.name as supplier_name, o.number as order_number from supplier_bills b join suppliers s on s.id = b.supplier_id join purchase_orders o on o.id = b.purchase_order_id where true ${p.status?.length ? tx`and b.status = any(${p.status})` : tx``} ${p.supplier ? tx`and b.supplier_id = ${p.supplier}` : tx``} ${p.order ? tx`and b.purchase_order_id = ${p.order}` : tx``} ${p.search ? tx`and (b.number ilike ${like(p.search)} or b.supplier_invoice_number ilike ${like(p.search)} or s.name ilike ${like(p.search)})` : tx``} ${need(tx, "bills", p)} order by b.due_date, b.created_at, b.id ${paging(tx, p)}`,
  );
export const billLines = async (tx: Tx, billId: string) => [
  ...(await tx<
    (Row<"supplier_bill_lines"> & { description: string; ordered: number; accepted: number; po_unit: number })[]
  >`select l.*, p.description, p.quantity as ordered, p.accepted, p.unit_cost_minor as po_unit from supplier_bill_lines l join po_lines p on p.id = l.po_line_id where bill_id = ${billId} order by p.description`),
];
export const payments = async (tx: Tx, p: Page & { supplier?: string | null; order?: string; bill?: string }) =>
  split(
    await tx<
      (Row<"supplier_payments"> & { supplier_name: string; order_number: string; used: number })[]
    >`select y.*, s.name as supplier_name, o.number as order_number, coalesce((select sum(a.amount_minor) from payment_allocations a where a.payment_id = y.id), 0)::int8 as used from supplier_payments y join suppliers s on s.id = y.supplier_id left join purchase_orders o on o.id = y.purchase_order_id where true ${p.supplier ? tx`and y.supplier_id = ${p.supplier}` : tx``} ${p.order ? tx`and y.purchase_order_id = ${p.order}` : tx``} ${p.bill ? tx`and exists (select 1 from payment_allocations a where a.payment_id = y.id and a.bill_id = ${p.bill})` : tx``} order by y.paid_on desc, y.created_at desc, y.id ${paging(tx, p)}`,
  );
export const supplierReturns = async (tx: Tx) => [
  ...(await tx<
    (Row<"supplier_returns"> & {
      supplier_name: string;
      order_number: string;
      lines: { description: string; quantity: number }[];
    })[]
  >`select r.*, s.name as supplier_name, o.number as order_number, (select jsonb_agg(jsonb_build_object('description', p.description, 'quantity', l.quantity)) from supplier_return_lines l join po_lines p on p.id = l.po_line_id where l.return_id = r.id) as lines from supplier_returns r join suppliers s on s.id = r.supplier_id join purchase_orders o on o.id = r.purchase_order_id order by r.created_at desc limit 200`),
];

export const stock = async (
  tx: Tx,
  p: Page & { low?: boolean; level?: "ok" | "low" | "out" | null; warehouse?: string | null },
) =>
  split(
    await tx<
      {
        variant_id: string;
        product_id: string;
        sku: string;
        barcode: string | null;
        name: string;
        title: string;
        warehouse: string;
        on_hand: number;
        reserved: number;
        available: number;
        reorder_level: number;
        reorder_quantity: number;
        incoming: number;
        bins: string | null;
      }[]
    >`select v.id as variant_id, v.product_id, v.sku, v.barcode, p.name, v.title, w.code as warehouse, s.on_hand, s.reserved, s.available, v.reorder_level, v.reorder_quantity,
  (select coalesce(sum(l.quantity - l.received - l.missing), 0)::int from po_lines l join purchase_orders o on o.id = l.purchase_order_id where l.variant_id = v.id and o.warehouse_id = s.warehouse_id and o.status in ('sent','accepted','in_procurement','ready_to_ship','shipped','partially_received')) as incoming,
  (select string_agg(distinct trim(b.rack || ' ' || b.code), ', ') from lot_stock x join lots l on l.id = x.lot_id join bins b on b.id = x.bin_id where l.variant_id = v.id and b.warehouse_id = s.warehouse_id and x.on_hand > 0) as bins
  from variant_stock s join variants v on v.id = s.variant_id join products p on p.id = v.product_id join warehouses w on w.id = s.warehouse_id where true ${p.low ? tx`and s.available <= v.reorder_level` : tx``} ${p.level ? tx`and v.active and ${p.level === "out" ? tx`s.available <= 0` : p.level === "low" ? tx`s.available <= v.reorder_level and s.available > 0` : tx`s.available > v.reorder_level`}` : tx``} ${p.warehouse ? tx`and s.warehouse_id = ${p.warehouse}` : tx``} ${p.search ? tx`and (v.sku ilike ${like(p.search)} or v.barcode = ${p.search} or p.name ilike ${like(p.search)})` : tx``} order by s.available - v.reorder_level, p.name, v.id, s.warehouse_id ${paging(tx, p)}`,
  );
export const lots = async (tx: Tx, productId: string) => [
  ...(await tx<
    {
      id: string;
      sku: string;
      batch_number: string;
      received_at: Date;
      unit_cost_minor: string;
      cost_status: string;
      supplier: string | null;
      on_hand: number;
      bins: string | null;
    }[]
  >`select l.id, v.sku, l.batch_number, l.received_at, l.unit_cost_minor, l.cost_status, s.name as supplier, coalesce(sum(x.on_hand), 0)::int as on_hand, string_agg(trim(b.rack || ' ' || b.code), ', ') filter (where x.on_hand > 0) as bins from lots l join variants v on v.id = l.variant_id left join suppliers s on s.id = l.supplier_id left join lot_stock x on x.lot_id = l.id left join bins b on b.id = x.bin_id where v.product_id = ${productId} group by l.id, v.id, s.id order by l.received_at desc`),
];
export const movements = async (tx: Tx, p: Page & { product?: string }) =>
  split(
    await tx<
      (Row<"inventory_movements"> & { sku: string; bin: string; batch_number: string })[]
    >`select m.*, v.sku, trim(b.rack || ' ' || b.code) as bin, l.batch_number from inventory_movements m join variants v on v.id = m.variant_id join bins b on b.id = m.bin_id join lots l on l.id = m.lot_id where true ${p.product ? tx`and v.product_id = ${p.product}` : tx``} ${p.search ? tx`and (v.sku ilike ${like(p.search)} or m.type = ${p.search})` : tx``} order by m.id desc ${paging(tx, p)}`,
  );
export const binOptions = async (tx: Tx, warehouseId?: string) => [
  ...(await tx<
    { id: string; warehouse_id: string; label: string }[]
  >`select b.id, b.warehouse_id, w.code || ' ' || trim(b.rack || ' ' || b.code) as label from bins b join warehouses w on w.id = b.warehouse_id where b.active ${warehouseId ? tx`and b.warehouse_id = ${warehouseId}` : tx``} order by label`),
];
export const pricing = async (tx: Tx) => [
  ...(await tx<
    {
      variant_id: string;
      product_id: string;
      sku: string;
      name: string;
      title: string;
      price_minor: number | null;
      cost: string | null;
      final: boolean | null;
      on_hand: number;
    }[]
  >`select v.id as variant_id, v.product_id, v.sku, v.title, p.name, v.price_minor, c.cost, c.final, coalesce(c.qty, 0)::int as on_hand from variants v join products p on p.id = v.product_id left join lateral (select coalesce(sum(l.unit_cost_minor * q.n) / nullif(sum(q.n), 0), max(l.unit_cost_minor))::numeric(16,4) as cost, bool_and(l.cost_status = 'final') as final, sum(q.n) as qty from lots l left join lateral (select sum(on_hand) as n from lot_stock s where s.lot_id = l.id) q on true where l.variant_id = v.id) c on true where v.active and p.status <> 'archived' order by v.price_minor is not null, p.name limit 500`),
];

export const events = async (tx: Tx, p: Page) =>
  split(
    await tx<
      Row<"financial_events">[]
    >`select * from financial_events where true ${p.status?.length ? tx`and status = any(${p.status})` : tx``} ${p.search ? tx`and (type ilike ${like(p.search)} or refs::text ilike ${like(p.search)})` : tx``} order by created_at desc, id ${paging(tx, p)}`,
  );
export const eventCounts = async (tx: Tx) =>
  Object.fromEntries(
    (await tx<{ status: string; n: number }[]>`select status, count(*)::int as n from financial_events group by 1`).map(
      (r) => [r.status, r.n],
    ),
  ) as Record<string, number>;
/** Never the content: queued emails hold sign-in links. */
export const outbox = async (tx: Tx, p: Page) =>
  split(
    await tx<
      Omit<Row<"outbox">, "payload">[]
    >`select id, destination, type, idempotency_key, status, external_reference, attempts, error_history, next_attempt_at, locked_until, delivered_at, created_at from outbox where true ${p.status?.length ? tx`and status = any(${p.status})` : tx``} order by created_at desc, id ${paging(tx, p)}`,
  );
export const inbox = async (tx: Tx) => [
  ...(await tx<Row<"webhook_inbox">[]>`select * from webhook_inbox order by created_at desc limit 50`),
];
export const productSync = async (tx: Tx) => [
  ...(await tx<
    {
      id: string;
      name: string;
      status: string;
      compliance_status: string;
      unpriced: boolean;
      available: number;
      external_id: string | null;
      synced_at: Date | null;
      job_status: string | null;
      job_error: string | null;
    }[]
  >`select p.id, p.name, p.status, p.compliance_status, coalesce((select bool_or(price_minor is null) from variants v where v.product_id = p.id and v.active), true) as unpriced, coalesce((select sum(available)::int from variant_stock s join variants v on v.id = s.variant_id where v.product_id = p.id), 0) as available, m.external_id, m.synced_at, j.status as job_status, j.error_history -> -1 ->> 'message' as job_error
  from products p left join integration_mappings m on m.provider = 'shopify' and m.entity = 'product' and m.internal_id = p.id left join lateral (select status, error_history from outbox o where o.type = 'product.publish' and o.idempotency_key like 'product:' || p.id || ':%' order by created_at desc limit 1) j on true where p.status <> 'archived' order by m.external_id is not null, p.name limit 300`),
];
export const people = async (tx: Tx) => [
  ...(await tx<
    { user_id: string; email: string; full_name: string; active: boolean; roles: string[] }[]
  >`select p.user_id, p.email, p.full_name, p.active, array_agg(r.role order by r.role) as roles from profiles p join staff_roles r using (user_id) where p.email not like '%@api.invalid' group by p.user_id order by p.full_name`),
];
export const auditTrail = async (tx: Tx, p: Page & { entity?: string }) =>
  split(
    await tx<
      Row<"audit_events">[]
    >`select * from audit_events where true ${p.entity ? tx`and entity_id = ${p.entity}` : tx``} ${p.search ? tx`and (action ilike ${like(p.search)} or actor_label ilike ${like(p.search)} or details::text ilike ${like(p.search)})` : tx``} order by id desc ${paging(tx, p)}`,
  );
export const categories = async (tx: Tx) =>
  (await tx<{ category: string }[]>`select distinct category from products where category <> '' order by 1`).map(
    (r) => r.category,
  );
export const supplierBalance = async (tx: Tx, supplierId: string) => [
  ...(await tx<
    { currency: string; billed: number; credited: number; paid: number; advances: number }[]
  >`select c.currency, coalesce((select sum(total_minor) from supplier_bills b where b.supplier_id = ${supplierId} and b.currency = c.currency and b.status in ('approved','partially_paid','paid')), 0)::int8 as billed, coalesce((select sum(k.amount_minor - coalesce((select sum(u.amount_minor) from supplier_credit_uses u where u.credit_id = k.id and u.bill_id is null), 0)) from supplier_credits k join supplier_bills b on b.id = k.bill_id where k.supplier_id = ${supplierId} and k.currency = c.currency and k.status = 'approved' and b.status in ('approved','partially_paid','paid')), 0)::int8 as credited, coalesce((select sum(amount_minor) from supplier_payments p where p.supplier_id = ${supplierId} and p.currency = c.currency), 0)::int8 as paid, coalesce((select sum(p.amount_minor - coalesce((select sum(a.amount_minor) from payment_allocations a where a.payment_id = p.id), 0)) from supplier_payments p where p.supplier_id = ${supplierId} and p.currency = c.currency and p.kind = 'advance'), 0)::int8 as advances from (select distinct currency from purchase_orders where supplier_id = ${supplierId}) c`),
];
export const shipmentsOfOrder = async (tx: Tx, orderId: string) => [
  ...(await tx<
    { id: string; number: string; status: string; expected_at: string | null }[]
  >`select distinct h.id, h.number, h.status, h.expected_at from shipments h join shipment_lines l on l.shipment_id = h.id join po_lines p on p.id = l.po_line_id where p.purchase_order_id = ${orderId} order by h.number`),
];
export type LandedLine = Row<"landed_cost_lines"> & { sku: string; name: string };
export const landedLines = async (tx: Tx, runId: string) => [
  ...(await tx<
    LandedLine[]
  >`select l.*, v.sku, p.name from landed_cost_lines l join variants v on v.id = l.variant_id join products p on p.id = v.product_id where run_id = ${runId} order by v.sku`),
];
/** Purchase orders and customer orders that hold this product, newest first. */
export const productPurchases = async (tx: Tx, productId: string) => [
  ...(await tx<
    { id: string; number: string; supplier_name: string; status: string; quantity: number; created_at: Date }[]
  >`select o.id, o.number, s.name as supplier_name, o.status, sum(l.quantity)::int as quantity, o.created_at from po_lines l join purchase_orders o on o.id = l.purchase_order_id join suppliers s on s.id = o.supplier_id join variants v on v.id = l.variant_id
  where v.product_id = ${productId} group by o.id, s.name order by o.created_at desc limit 50`),
];
export const productOrders = async (tx: Tx, productId: string) => [
  ...(await tx<
    { id: string; number: string; status: string; quantity: number; placed_at: Date }[]
  >`select o.id, o.number, o.status, sum(l.quantity)::int as quantity, o.placed_at from order_lines l join orders o on o.id = l.order_id join variants v on v.id = l.variant_id
  where v.product_id = ${productId} group by o.id order by o.placed_at desc limit 50`),
];
/** What happened to one record, for its History list. */
export const recordEvents = async (tx: Tx, type: string, id: string) => [
  ...(await tx<
    { id: number; action: string; actor_label: string; details: Record<string, unknown>; created_at: Date }[]
  >`select id, action, actor_label, details, created_at from audit_events where entity_type = ${type} and entity_id = ${id} order by id desc limit 50`),
];
