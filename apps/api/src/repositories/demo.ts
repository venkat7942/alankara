import type { Tx } from "./db";
import type { Row } from "./base";

export type Batch = Row<"demo_batches">;
/** Lets one request at a time work on a batch. Null when another one is at it. */
export async function claim(tx: Tx, id: string): Promise<Batch | null> {
  const [row] =
    await tx`update demo_batches set locked_until = now() + interval '2 minutes', status = 'running', error = '' where id = ${id} and status in ('running','failed') and (locked_until is null or locked_until < now()) returning *`;
  return (row as Batch) ?? null;
}
export const progress = (tx: Tx, id: string, done: number, state: object) =>
  tx`update demo_batches set done = ${done}, state = ${tx.json(state as never)}, locked_until = now() + interval '2 minutes' where id = ${id}`;
export const finish = (tx: Tx, id: string, status: string, error = "") =>
  tx`update demo_batches set status = ${status}, error = ${error}, locked_until = null, counts = (
    select coalesce(jsonb_object_agg(table_name, n), '{}') from (select table_name, count(*) n from demo_records where batch_id = ${id} group by 1) x) where id = ${id}`;
export const release = (tx: Tx, id: string) => tx`update demo_batches set locked_until = null where id = ${id}`;

/** The variants of this batch that customers can buy now, with what is free. */
export async function sellable(tx: Tx, batch: string, atLeast: number) {
  return (await tx`select v.id, v.sku, coalesce(nullif(p.display_name, ''), p.name) as title, coalesce(v.sale_price_minor, v.price_minor) as price, sum(s.on_hand - s.reserved)::int as free
    from demo_records d join products p on d.table_name = 'products' and p.id::text = d.record_id
    join variants v on v.product_id = p.id and v.active join variant_stock s on s.variant_id = v.id join warehouses w on w.id = s.warehouse_id and w.is_default
    where d.batch_id = ${batch} and p.web_status = 'published' and p.status = 'active' and p.site_mode = 'sell' and v.price_minor is not null
    group by v.id, p.id having sum(s.on_hand - s.reserved) >= ${atLeast} order by v.sku`) as unknown as {
    id: string;
    sku: string;
    title: string;
    price: number;
    free: number;
  }[];
}
/** Private files and public picture copies that go with the records. */
export async function files(tx: Tx, batch: string) {
  const [row] = await tx<{ files: string[]; pictures: string[] }[]>`select
    (select coalesce(array_agg(o.path), '{}') from documents o join demo_records d on d.batch_id = ${batch} and d.table_name = 'documents' and d.record_id = o.id::text) as files,
    (select coalesce(array_agg(i.public_path), '{}') from product_images i join demo_records d on d.batch_id = ${batch} and d.table_name = 'documents' and d.record_id = i.document_id::text where i.public_path <> '') as pictures`;
  return row!;
}
export async function blockers(tx: Tx, batch: string, also: string[]) {
  return (await tx`select distinct table_name, record_id from app.demo_blockers(${batch}, ${also}) order by 1, 2 limit 500`) as unknown as {
    table_name: string;
    record_id: string;
  }[];
}
export const remove = (tx: Tx, batch: string) => tx`select app.remove_demo_batch(${batch})`;

/** The records a person would look for, with the name they know them by and their page. */
const SHOWN = {
  products: ["Products", "name", "/admin/products/"],
  suppliers: ["Suppliers", "name", "/admin/suppliers/"],
  proposals: ["Supplier proposals", "name", "/admin/proposals/"],
  purchase_orders: ["Purchase orders", "number", "/admin/purchase-orders/"],
  shipments: ["Shipments", "number", "/admin/shipments/"],
  supplier_bills: ["Supplier bills", "number", "/admin/bills/"],
  supplier_payments: ["Supplier payments", "number", ""],
  supplier_disputes: ["Supplier disputes", "number", ""],
  receipts: ["Goods counted in", "number", ""],
  customers: ["Customers", "name", ""],
  orders: ["Customer orders", "number", "/admin/orders/"],
  customer_returns: ["Customer returns", "number", ""],
  refunds: ["Refunds", "number", ""],
  warehouses: ["Warehouses", "name", ""],
} as const;
export type Shown = keyof typeof SHOWN;
export async function records(tx: Tx, batch: string) {
  const out = [];
  for (const [table, [label, name, path]] of Object.entries(SHOWN)) {
    const list =
      await tx`select t.id, t.${tx(name)} as name from ${tx(table)} t join demo_records d on d.batch_id = ${batch} and d.table_name = ${table} and d.record_id = t.id::text order by 2 limit 200`;
    if (list.length)
      out.push({
        table,
        label,
        rows: list.map((r) => ({ id: r.id as string, name: r.name as string, path: path && path + r.id })),
      });
  }
  return out;
}
/** The kinds that app.demo_blockers lets go along with a batch. */
const GOING = ["orders", "purchase_orders", "shipments", "supplier_bills", "proposals", "supplier_payments"];
/** Words for a record that stands in the way, such as "Order SO-00012". */
export async function named(tx: Tx, table: string, id: string) {
  const known = SHOWN[table as Shown];
  if (!known)
    return {
      name: "Goods of your own that were counted or shipped with a sample record",
      path: "",
      own: false,
      can_go: false,
    };
  const [r] = await tx`select ${tx(known[1])} as name from ${tx(table)} where id = ${id}`;
  return {
    name: `${known[0]}: ${r?.name ?? id}`,
    path: known[2] && known[2] + id,
    own: true,
    can_go: GOING.includes(table),
  };
}
