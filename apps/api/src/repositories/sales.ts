import type { Row } from "./base";
import type { Tx } from "./db";

export async function customerByEmail(tx: Tx, email: string): Promise<Row<"customers"> | null> {
  const [row] = await tx`select * from customers where lower(email) = lower(${email}) limit 1`;
  return (row as Row<"customers">) ?? null;
}
/** The Shopify link decides first; the SKU is the fallback. */
export async function variantFor(tx: Tx, externalId: string | null, sku: string): Promise<string | null> {
  if (externalId) {
    const [row] = await tx<
      { id: string }[]
    >`select internal_id as id from integration_mappings where provider = 'shopify' and entity = 'variant' and external_id = ${externalId}`;
    if (row) return row.id;
  }
  if (!sku) return null;
  const [row] = await tx<{ id: string }[]>`select id from variants where sku = ${sku}`;
  return row?.id ?? null;
}
export async function packedNotShipped(tx: Tx, orderId: string): Promise<Record<string, number>> {
  const rows = await tx<
    { id: string; n: number }[]
  >`select l.order_line_id as id, sum(l.quantity)::int as n from fulfillment_lines l join fulfillments f on f.id = l.fulfillment_id where f.order_id = ${orderId} and f.status = 'packed' group by 1`;
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}
export async function openReturnUnits(tx: Tx, lineId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(l.quantity), 0)::int as n from customer_return_lines l join customer_returns r on r.id = l.return_id where l.order_line_id = ${lineId} and r.status not in ('rejected','cancelled')`;
  return row!.n;
}
/** Lots this line was shipped from, less what already came back to each. */
export async function lotsSold(tx: Tx, lineId: string) {
  return [
    ...(await tx<
      { lot_id: string; unit_cost_minor: string; free: number }[]
    >`select fl.lot_id, max(fl.unit_cost_minor) as unit_cost_minor, (sum(fl.quantity) - coalesce((select sum(m.quantity) from inventory_movements m where m.type = 'customer_return' and m.reference_id = ${lineId} and m.lot_id = fl.lot_id), 0))::int as free
    from fulfillment_lots fl join fulfillment_lines l on l.id = fl.fulfillment_line_id where l.order_line_id = ${lineId} group by fl.lot_id order by fl.lot_id`),
  ];
}
