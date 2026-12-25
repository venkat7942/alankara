import type { Tx } from "./db";

export type Filters = {
  from: string;
  to: string;
  category: string | null;
  product: string | null;
  supplier: string | null;
  warehouse: string | null;
  timezone: string;
};
const variantRule = (
  tx: Tx,
  f: Filters,
  column: string,
) => tx`${f.category ? tx`and exists (select 1 from variants v1 join products p1 on p1.id = v1.product_id where v1.id = ${tx(column)} and p1.category = ${f.category})` : tx``}
  ${f.product ? tx`and exists (select 1 from variants v2 where v2.id = ${tx(column)} and v2.product_id = ${f.product})` : tx``}
  ${f.supplier ? tx`and exists (select 1 from supplier_products s3 where s3.variant_id = ${tx(column)} and s3.supplier_id = ${f.supplier})` : tx``}`;

/** One row per sold order line. Shipping, fees, label cost and refunds are shared by each line's part of the order. */
const lineEconomics = (tx: Tx, f: Filters) => tx`
  with sold as (
    select l.id, l.order_id, l.variant_id, l.title, l.sku, (l.quantity - l.cancelled) as units, l.fulfilled, l.returned,
      round((l.quantity * l.unit_price_minor - l.discount_minor) * (l.quantity - l.cancelled)::numeric / nullif(l.quantity, 0)) as net,
      o.placed_at, o.shipping_minor, o.fees_minor, o.warehouse_id, case when o.total_minor > 0 then o.refunded_minor * (o.total_minor - o.tax_minor)::numeric / o.total_minor else 0 end as refunded,
      (select coalesce(sum(shipping_cost_minor), 0) from fulfillments x where x.order_id = o.id and x.status in ('shipped','delivered')) as label,
      (select coalesce(sum(x.quantity * x.unit_cost_minor), 0) from fulfillment_lots x join fulfillment_lines y on y.id = x.fulfillment_line_id where y.order_line_id = l.id) as shipped_cost,
      (select coalesce(sum(m.quantity * m.unit_cost_minor), 0) from inventory_movements m where m.type = 'customer_return' and m.reference_id = l.id) as returned_cost,
      (l.quantity - l.cancelled - l.fulfilled) * coalesce((select avg(unit_cost_minor) from lots where variant_id = l.variant_id), 0) as expected_cost
    from order_lines l join orders o on o.id = l.order_id
    where o.status <> 'cancelled' and o.payment_status in ('paid','partially_paid','partially_refunded','refunded') and (o.placed_at at time zone ${f.timezone})::date between ${f.from}::date and ${f.to}::date
  ), shared as (select s.*, coalesce(net / nullif(sum(net) over (partition by order_id), 0), 1.0 / count(*) over (partition by order_id)) as part from sold s),
  eco as (select id, order_id, variant_id, title, sku, units, returned, warehouse_id, net + shipping_minor * part - refunded * part as sales, shipped_cost - returned_cost + expected_cost as cogs, fees_minor * part as fees, label * part as label, refunded * part as refunds from shared
    where true ${variantRule(tx, f, "variant_id")} ${f.warehouse ? tx`and warehouse_id = ${f.warehouse}` : tx``})`;

/** One question to the database, so the home page waits for one answer. Each part gives exactly one row. */
export async function dashboard(tx: Tx, f: Filters) {
  const sales = tx`${lineEconomics(tx, f)} select coalesce(round(sum(sales)), 0)::int8 as sales, coalesce(round(sum(sales - cogs)), 0)::int8 as gross_profit, coalesce(round(sum(sales - cogs - fees - label)), 0)::int8 as contribution, coalesce(round(sum(refunds)), 0)::int8 as refunds, count(distinct order_id)::int as orders, coalesce(sum(units), 0)::int as units from eco`;
  const wh = f.warehouse;
  const buying = tx`select
    (select coalesce(sum(round(l.quantity * l.unit_cost_minor * p.fx_rate)), 0)::int8 from po_lines l join purchase_orders p on p.id = l.purchase_order_id where p.status not in ('draft','rejected','cancelled') and (p.created_at at time zone ${f.timezone})::date between ${f.from}::date and ${f.to}::date ${f.supplier ? tx`and p.supplier_id = ${f.supplier}` : tx``} ${wh ? tx`and p.warehouse_id = ${wh}` : tx``} ${variantRule(tx, { ...f, supplier: null }, "variant_id")}) as purchases,
    (select count(*)::int from purchase_orders p where p.status in ('approved','sent','accepted','in_procurement','ready_to_ship') ${f.supplier ? tx`and p.supplier_id = ${f.supplier}` : tx``} ${wh ? tx`and p.warehouse_id = ${wh}` : tx``}) as pending_pos,
    (select count(*)::int from shipments s where s.status in ('dispatched','in_transit','customs_clearance','released') ${f.supplier ? tx`and s.supplier_id = ${f.supplier}` : tx``} ${wh ? tx`and s.warehouse_id = ${wh}` : tx``}) as in_transit`;
  const owed = tx`select
    (select coalesce(sum(round((p.amount_minor - coalesce((select sum(a.amount_minor) from payment_allocations a where a.payment_id = p.id), 0)) * p.fx_rate)), 0)::int8 from supplier_payments p where p.kind = 'advance' ${f.supplier ? tx`and p.supplier_id = ${f.supplier}` : tx``}) as advances,
    (select coalesce(sum(round((b.total_minor - b.credited_minor - b.paid_minor) * b.fx_rate)), 0)::int8 from supplier_bills b where b.status in ('approved','partially_paid') ${f.supplier ? tx`and b.supplier_id = ${f.supplier}` : tx``}) as bills_owed,
    (select count(*)::int from supplier_bills b where b.status in ('submitted','matched','on_hold') ${f.supplier ? tx`and b.supplier_id = ${f.supplier}` : tx``}) as bills_waiting`;
  const shelf = tx`select coalesce(sum(s.on_hand), 0)::int as on_hand, coalesce(round(sum(s.on_hand * l.unit_cost_minor)), 0)::int8 as value from lot_stock s join lots l on l.id = s.lot_id join bins b on b.id = s.bin_id where true ${wh ? tx`and b.warehouse_id = ${wh}` : tx``} ${variantRule(tx, f, "variant_id")}`;
  const flow = tx`select
    count(*) filter (where status in ('received','payment_pending'))::int as orders_unpaid,
    count(*) filter (where status in ('payment_confirmed','picking','packing','ready_to_ship'))::int as orders_to_ship,
    count(*) filter (where status = 'shipped')::int as orders_moving,
    count(*) filter (where status in ('delivered','closed'))::int as orders_delivered
    from orders where (placed_at at time zone ${f.timezone})::date between ${f.from}::date and ${f.to}::date ${wh ? tx`and warehouse_id = ${wh}` : tx``}`;
  // Only products that were in stock at least once: a new one is not "out".
  const shelves = tx`select
    count(*) filter (where free > level)::int as stock_ok,
    count(*) filter (where free <= level and free > 0)::int as stock_low,
    count(*) filter (where free <= 0)::int as stock_out
    from (select v.reorder_level as level, coalesce(sum(s.available), 0) as free from variants v join variant_stock s on s.variant_id = v.id where v.active ${wh ? tx`and s.warehouse_id = ${wh}` : tx``} ${variantRule(tx, f, "v.id")} group by v.id) x`;
  const work = tx`select
    (select count(*)::int from orders where (placed_at at time zone ${f.timezone})::date = (now() at time zone ${f.timezone})::date and status <> 'cancelled' ${wh ? tx`and warehouse_id = ${wh}` : tx``}) as orders_today,
    (select count(*)::int from orders where status in ('payment_confirmed','picking','packing','ready_to_ship') ${wh ? tx`and warehouse_id = ${wh}` : tx``}) as to_fulfill,
    (select count(*)::int from customer_returns where status in ('requested','approved','received','inspected')) as returns_open,
    (select count(*)::int from products p where p.status <> 'archived' and exists (select 1 from variants v join variant_stock s on s.variant_id = v.id where v.product_id = p.id and s.on_hand > 0) and not exists (select 1 from integration_mappings m where m.entity = 'product' and m.internal_id = p.id) ${f.category ? tx`and p.category = ${f.category}` : tx``} ${f.product ? tx`and p.id = ${f.product}` : tx``}) as to_publish,
    (select count(*)::int from (select v.id from variants v left join variant_stock s on s.variant_id = v.id where v.active group by v.id having coalesce(sum(s.available), 0) <= v.reorder_level and exists (select 1 from lots x where x.variant_id = v.id)) z) as low_stock,
    (select count(*)::int from financial_events where status <> 'delivered') as books_waiting,
    (select count(*)::int from outbox where status in ('failed','dead')) + (select count(*)::int from webhook_inbox where status in ('failed','dead')) as shopify_failures,
    (select count(*)::int from financial_events where status in ('failed','dead')) as books_failures,
    (select count(*)::int from proposals where status in ('submitted','negotiating')) as proposals_waiting,
    (select count(*)::int from suppliers where status = 'under_review') as suppliers_waiting,
    (select count(*)::int from orders where exception <> '' and status not in ('cancelled','closed')) as order_exceptions`;
  const [row] =
    await tx`select * from (${sales}) a, (${buying}) b, (${owed}) c, (${shelf}) d, (${work}) e, (${flow}) g, (${shelves}) h`;
  return { ...row } as Record<string, number>;
}
export type ProductProfit = {
  product_id: string | null;
  title: string;
  units: number;
  sales: number;
  cogs: number;
  fees: number;
  label: number;
  refunds: number;
  contribution: number;
};
export async function byProduct(tx: Tx, f: Filters, limit = 200) {
  return [
    ...(await tx<
      ProductProfit[]
    >`${lineEconomics(tx, f)} select v.product_id, coalesce(max(p.name), max(e.title)) as title, sum(e.units)::int as units, round(sum(e.sales))::int8 as sales, round(sum(e.cogs))::int8 as cogs, round(sum(e.fees))::int8 as fees, round(sum(e.label))::int8 as label, round(sum(e.refunds))::int8 as refunds, round(sum(e.sales - e.cogs - e.fees - e.label))::int8 as contribution
    from eco e left join variants v on v.id = e.variant_id left join products p on p.id = v.product_id group by v.product_id order by units desc, sales desc limit ${limit}`),
  ];
}
export async function orderProfit(tx: Tx, orderId: string, f: Filters) {
  const [row] = await tx<
    { sales: number; cogs: number; fees: number; label: number; contribution: number }[]
  >`${lineEconomics(tx, f)} select round(sum(sales))::int8 as sales, round(sum(cogs))::int8 as cogs, round(sum(fees))::int8 as fees, round(sum(label))::int8 as label, round(sum(sales - cogs - fees - label))::int8 as contribution from eco where order_id = ${orderId}`;
  return row?.sales == null ? null : row;
}
/** Stock that has sat longest, with its last sale. */
export async function aging(tx: Tx, f: Filters) {
  return [
    ...(await tx<
      {
        product_id: string;
        name: string;
        sku: string;
        batch_number: string;
        on_hand: number;
        days: number;
        value: number;
        last_sale: Date | null;
      }[]
    >`select v.product_id, p.name, v.sku, l.batch_number, sum(s.on_hand)::int as on_hand, (now()::date - l.received_at::date) as days, round(sum(s.on_hand) * l.unit_cost_minor)::int8 as value, (select max(m.created_at) from inventory_movements m where m.variant_id = v.id and m.type = 'sale') as last_sale
    from lot_stock s join lots l on l.id = s.lot_id join variants v on v.id = l.variant_id join products p on p.id = v.product_id join bins b on b.id = s.bin_id where s.on_hand > 0 ${f.warehouse ? tx`and b.warehouse_id = ${f.warehouse}` : tx``} ${variantRule(tx, f, "variant_id")} group by l.id, v.id, p.id order by days desc, value desc limit 300`),
  ];
}
export async function slowMovers(tx: Tx, f: Filters) {
  return [
    ...(await tx<
      { product_id: string; name: string; on_hand: number; sold: number }[]
    >`select p.id as product_id, p.name, sum(s.on_hand)::int as on_hand, coalesce((select -sum(m.quantity) from inventory_movements m join variants x on x.id = m.variant_id where x.product_id = p.id and m.type = 'sale' and (m.created_at at time zone ${f.timezone})::date between ${f.from}::date and ${f.to}::date), 0)::int as sold
    from products p join variants v on v.product_id = p.id join variant_stock s on s.variant_id = v.id where s.on_hand > 0 ${f.warehouse ? tx`and s.warehouse_id = ${f.warehouse}` : tx``} ${f.category ? tx`and p.category = ${f.category}` : tx``} group by p.id order by sold, on_hand desc limit 10`),
  ];
}
export async function supplierPerformance(tx: Tx) {
  return [
    ...(await tx<
      {
        id: string;
        name: string;
        orders: number;
        ordered: number;
        accepted: number;
        bad: number;
        purchased_usd: number;
        late: number;
        shipped: number;
      }[]
    >`select s.id, s.name, count(distinct p.id)::int as orders, coalesce(sum(l.quantity), 0)::int as ordered, coalesce(sum(l.accepted), 0)::int as accepted, coalesce(sum(l.damaged + l.rejected + l.missing), 0)::int as bad, coalesce(round(sum(l.quantity * l.unit_cost_minor * p.fx_rate)), 0)::int8 as purchased_usd,
    (select count(distinct h.id)::int from shipments h join shipment_lines hl on hl.shipment_id = h.id join po_lines pl on pl.id = hl.po_line_id join purchase_orders q on q.id = pl.purchase_order_id where h.supplier_id = s.id and h.dispatched_at::date > q.expected_ship_date) as late, (select count(*)::int from shipments h where h.supplier_id = s.id and h.dispatched_at is not null) as shipped
    from suppliers s left join purchase_orders p on p.supplier_id = s.id and p.status not in ('draft','rejected','cancelled') left join po_lines l on l.purchase_order_id = p.id group by s.id order by purchased_usd desc, s.name`),
  ];
}
