import type { Tx } from "./db";

/**
 * Totals of the business, each worked out twice from different records. When both agree, neither was lost or counted
 * twice. Money is in cents, and in dollars unless the label says otherwise.
 */
export type Total = {
  key: string;
  label: string;
  unit: "money" | "units";
  from: string;
  a: number;
  also: string;
  b: number;
};
export async function totals(tx: Tx): Promise<Total[]> {
  const event = (types: string) =>
    `(select coalesce(sum(usd_minor), 0)::int8 from financial_events where type in (${types}))`;
  const moved = (types: string, sign = "") =>
    `(select ${sign}coalesce(sum(quantity), 0)::int8 from inventory_movements where type in (${types}))`;
  const list: [string, string, Total["unit"], string, string, string, string][] = [
    [
      "purchases",
      "Total purchases, in each order's own currency",
      "money",
      "purchase order totals",
      "(select coalesce(sum(total_minor), 0)::int8 from purchase_orders)",
      "their lines and tax",
      "(select coalesce(sum(l.quantity * l.unit_cost_minor), 0)::int8 from po_lines l) + (select coalesce(sum(tax_cost_minor + tax_recoverable_minor), 0)::int8 from purchase_orders)",
    ],
    [
      "supplier_payments",
      "Supplier payments",
      "money",
      "payments recorded",
      "(select coalesce(sum(base_minor), 0)::int8 from supplier_payments)",
      "events for Books",
      event("'supplier.payment.recorded','supplier.advance.recorded'"),
    ],
    [
      "bills_owed",
      "Outstanding supplier bills, in each bill's own currency",
      "money",
      "bills less paid and credited",
      "(select coalesce(sum(total_minor - paid_minor - credited_minor), 0)::int8 from supplier_bills where status in ('approved','partially_paid','paid'))",
      "bills less each payment and credit used on them",
      "(select coalesce(sum(b.total_minor - coalesce((select sum(a.amount_minor) from payment_allocations a where a.bill_id = b.id), 0) - coalesce((select sum(u.amount_minor) from supplier_credit_uses u where u.bill_id = b.id), 0)), 0)::int8 from supplier_bills b where b.status in ('approved','partially_paid','paid'))",
    ],
    [
      "goods_received",
      "Goods received in good order",
      "units",
      "counts at the door",
      "(select coalesce(sum(accepted), 0)::int8 from receipt_lines)",
      "purchase order lines",
      "(select coalesce(sum(accepted), 0)::int8 from po_lines)",
    ],
    [
      "inventory_added",
      "Inventory added by those counts",
      "units",
      "stock history",
      moved("'receipt'"),
      "counts at the door",
      "(select coalesce(sum(accepted), 0)::int8 from receipt_lines)",
    ],
    [
      "orders",
      "Paid orders received",
      "units",
      "orders with an invoice",
      "(select count(*)::int8 from orders where invoice_number is not null and total_minor > 0)",
      "sales events for Books",
      "(select count(*)::int8 from financial_events where type = 'sales.invoice.created' and amount_minor > 0)",
    ],
    [
      "customer_payments",
      "Customer payments",
      "money",
      "paid on orders",
      "(select coalesce(sum(paid_minor), 0)::int8 from orders)",
      "events for Books",
      event("'customer.payment.received'"),
    ],
    [
      "shipped",
      "Units shipped",
      "units",
      "parcels sent",
      "(select coalesce(sum(l.quantity), 0)::int8 from fulfillment_lines l join fulfillments f on f.id = l.fulfillment_id where f.status in ('shipped','delivered'))",
      "stock history",
      moved("'sale'", "-"),
    ],
    [
      "returns",
      "Units put back on the shelf from returns",
      "units",
      "returns inspected",
      "(select coalesce(sum(restocked), 0)::int8 from customer_return_lines)",
      "stock history",
      moved("'customer_return'"),
    ],
    [
      "refunds",
      "Refunds",
      "money",
      "refunded on orders",
      "(select coalesce(sum(refunded_minor), 0)::int8 from orders)",
      "completed refunds",
      "(select coalesce(sum(amount_minor), 0)::int8 from refunds where status = 'completed')",
    ],
    [
      "closing_inventory",
      "Closing inventory",
      "units",
      "stock on hand",
      "(select coalesce(sum(on_hand), 0)::int8 from variant_stock)",
      "every stock movement added up",
      "(select coalesce(sum(quantity), 0)::int8 from inventory_movements)",
    ],
    [
      "shelves",
      "Closing inventory by shelf",
      "units",
      "stock on hand",
      "(select coalesce(sum(on_hand), 0)::int8 from variant_stock)",
      "units on each shelf",
      "(select coalesce(sum(on_hand), 0)::int8 from lot_stock)",
    ],
    [
      "reserved",
      "Units held for orders",
      "units",
      "held in stock",
      "(select coalesce(sum(reserved), 0)::int8 from variant_stock)",
      "reservations",
      "(select coalesce(sum(quantity), 0)::int8 from reservations)",
    ],
    [
      "gross_sales",
      "Gross sales with shipping and tax",
      "money",
      "order totals",
      "(select coalesce(sum(total_minor), 0)::int8 from orders where invoice_number is not null)",
      "sales events for Books",
      event("'sales.invoice.created'"),
    ],
    [
      "cogs",
      "Cost of the goods shipped",
      "money",
      "cost of each lot used",
      "(select coalesce(sum(c), 0)::int8 from (select round(sum(x.quantity * x.unit_cost_minor)) c from fulfillment_lots x join fulfillment_lines l on l.id = x.fulfillment_line_id group by l.id) z)",
      "events for Books",
      event("'order.fulfilled'"),
    ],
  ];
  const [row] = await tx.unsafe(
    `select ${list.map(([k, , , , a, , b]) => `${a} as "${k}_a", ${b} as "${k}_b"`).join(", ")}`,
  );
  return list.map(([key, label, unit, from, , also]) => ({
    key,
    label,
    unit,
    from,
    also,
    a: Number(row![`${key}_a`]),
    b: Number(row![`${key}_b`]),
  }));
}
export async function waiting(tx: Tx) {
  const [row] = await tx<{ pending: number; failed: number; stuck: number }[]>`select
    (select count(*)::int from financial_events where status <> 'delivered') as pending,
    (select count(*)::int from financial_events where status in ('failed','dead')) + (select count(*)::int from outbox where status in ('failed','dead')) + (select count(*)::int from webhook_inbox where status in ('failed','dead')) as failed,
    (select count(*)::int from financial_events where status not in ('pending','delivered','failed','dead','delivering','processing')) as stuck`;
  return row!;
}
export type Found = { type: string; id: string; name: string; message: string };
const FOUND = {
  /** Businesses, warehouses and rates. */
  profile: `select 'business' type, id::text, name, 'The ' || case when email = '' then 'email address' else 'address' end || ' of the business is empty.' message from businesses where email = '' or address = '{}'::jsonb or coalesce(address ->> 'line1', '') = ''`,
  warehouse: `select 'warehouse' type, '' id, 'Warehouse' name, 'No main warehouse with a shelf is set up.' message where not exists (select 1 from warehouses w join bins b on b.warehouse_id = w.id where w.is_default)`,
  rate: `select 'currency' type, c.code id, c.code name, 'The last exchange rate is ' || coalesce('from ' || max(r.rate_date)::text, 'missing') || '.' message from (select distinct currency code from purchase_orders where status not in ('draft','cancelled','closed') and currency <> 'USD') c left join exchange_rates r on r.currency = c.code group by c.code having coalesce(max(r.rate_date), '2000-01-01') < current_date - 30`,
  supplier_contact: `select 'supplier' type, id::text, name, 'No email address and no phone number.' message from suppliers where status in ('approved','active') and coalesce(email, '') = '' and phone = ''`,
  supplier_review: `select 'supplier' type, id::text, name, 'Waits for your review.' message from suppliers where status = 'under_review'`,
  product_facts: `select 'product' type, p.id::text, p.name, 'In stock, but ' || concat_ws(' and ', case when p.description = '' then 'no description' end, case when not exists (select 1 from product_images i where i.product_id = p.id) then 'no photo' end) || '.' message from products p where p.status <> 'archived' and exists (select 1 from variants v join variant_stock s on s.variant_id = v.id where v.product_id = p.id and s.on_hand > 0) and (p.description = '' or not exists (select 1 from product_images i where i.product_id = p.id))`,
  no_category: `select 'product' type, p.id::text, p.name, 'Has no category, so nobody finds it by browsing.' message from products p where p.status <> 'archived' and p.category_id is null`,
  empty_category: `select 'category' type, c.id::text, c.name, 'No published product is in it. The website hides it.' message from categories c where c.active and c.parent_id is not null and not exists (select 1 from products p where p.category_id = c.id and p.web_status = 'published')`,
  negative: `select 'product' type, v.product_id::text id, v.sku name, 'On hand ' || s.on_hand || ', held ' || s.reserved || '.' message from variant_stock s join variants v on v.id = s.variant_id where s.on_hand < 0 or s.reserved < 0 or s.reserved > s.on_hand`,
  low: `select 'product' type, v.product_id::text id, v.sku name, sum(s.available) || ' left, the reorder level is ' || v.reorder_level || '.' message from variants v join variant_stock s on s.variant_id = v.id join products p on p.id = v.product_id where v.active and p.web_status = 'published' group by v.id having sum(s.available) <= v.reorder_level`,
  no_price: `select 'product' type, v.product_id::text id, v.sku name, 'On the website without a price.' message from variants v join products p on p.id = v.product_id where v.active and p.web_status = 'published' and p.site_mode = 'sell' and v.price_minor is null`,
  below_cost: `select 'product' type, v.product_id::text id, v.sku name, 'Sells at $' || to_char(least(v.price_minor, coalesce(v.sale_price_minor, v.price_minor)) / 100.0, 'FM999990.00') || ' and cost $' || to_char(max(l.unit_cost_minor) / 100, 'FM999990.00') || '.' message from variants v join products p on p.id = v.product_id join lots l on l.variant_id = v.id join lot_stock s on s.lot_id = l.id and s.on_hand > 0 where v.active and p.web_status = 'published' and v.price_minor is not null group by v.id having least(v.price_minor, coalesce(v.sale_price_minor, v.price_minor)) <= max(l.unit_cost_minor)`,
  not_live: `select 'product' type, p.id::text, p.name, 'Is marked as published, but customers have no version to see.' message from products p where p.web_status = 'published' and not exists (select 1 from publications x where x.entity_id::text = p.id::text and x.live)`,
  no_weight: `select 'product' type, v.product_id::text id, v.sku name, 'Has no weight, so no shipping label can be priced.' message from variants v join products p on p.id = v.product_id where v.active and p.web_status = 'published' and p.site_mode = 'sell' and v.weight_g = 0`,
  unpaid_mismatch: `select 'order' type, o.id::text, o.number name, 'Paid ' || o.paid_minor || ' cents, but its payments add up to ' || coalesce(sum(x.amount_minor), 0) || '.' message from orders o left join order_payments x on x.order_id = o.id and x.kind in ('sale','capture') and x.status = 'success' where o.channel <> 'replacement' and o.paid_minor > 0 group by o.id having coalesce(sum(x.amount_minor), 0) <> o.paid_minor`,
  late: `select 'order' type, id::text, number name, 'Paid ' || (current_date - placed_at::date) || ' days ago and not shipped.' message from orders where status in ('payment_confirmed','picking','packing','ready_to_ship') and placed_at < now() - interval '3 days'`,
  exception: `select 'order' type, id::text, number name, exception message from orders where exception <> '' and status not in ('cancelled','closed')`,
  slow_return: `select 'order' type, r.order_id::text id, r.number name, 'Open for ' || (current_date - r.created_at::date) || ' days.' message from customer_returns r where r.status in ('requested','approved','received','inspected') and r.created_at < now() - interval '7 days'`,
  return_rule: `select 'settings' type, '' id, 'Return window' name, 'No number of days is set, so customers cannot ask for a return themselves.' message from businesses where coalesce(settings ->> 'returnDays', '') = ''`,
  bill_hold: `select 'supplier_bill' type, id::text, number name, 'Differs from the order or from the goods.' message from supplier_bills where status = 'on_hold'`,
  open_tables: `select 'table' type, c.relname::text id, c.relname::text name, 'Row rules are switched off.' message from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity`,
  visitor_rights: `select 'table' type, c.relname::text id, c.relname::text name, 'A visitor may read or change this table directly.' message from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v') and exists (select 1 from pg_roles where rolname = 'anon') and has_table_privilege('anon', c.oid, 'select, insert, update, delete')`,
  two_live: `select 'product' type, entity_id::text id, entity_id::text name, 'Has ' || count(*) || ' versions on the website at once.' message from publications where live group by entity_id, entity_type having count(*) > 1`,
  shelf_gap: `select 'product' type, v.product_id::text id, v.sku name, 'Stock says ' || s.on_hand || ', its history says ' || coalesce(m.n, 0) || '.' message from variant_stock s join variants v on v.id = s.variant_id left join (select variant_id, warehouse_id, sum(quantity) n from inventory_movements group by 1, 2) m using (variant_id, warehouse_id) where s.on_hand <> coalesce(m.n, 0)`,
};
export type Question = keyof typeof FOUND;
/** The records that fail a check. At most 100 are kept, and the real number is given with them. */
export async function find(tx: Tx, q: Question): Promise<{ total: number; rows: Found[] }> {
  const rows = await tx.unsafe(
    `select *, count(*) over ()::int as total from (${FOUND[q]}) x order by name, id limit 100`,
  );
  return {
    total: (rows[0]?.total as number) ?? 0,
    rows: rows.map((r) => ({ type: r.type, id: r.id, name: r.name, message: r.message }) as Found),
  };
}
export const lastRuns = async (tx: Tx) =>
  (await tx`select r.*, (select coalesce(jsonb_object_agg(outcome, n), '{}') from (select outcome, count(distinct check_key)::int n from readiness_results x where x.run_id = r.id group by 1) c) as counts
    from readiness_runs r order by started_at desc limit 40`) as unknown as {
    id: string;
    kind: string;
    batch_id: string | null;
    started_at: Date;
    finished_at: Date | null;
    counts: Record<string, number>;
  }[];
