import type { ChannelOrder } from "@/integrations/types";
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
/** Keeps one payment event as the provider reports it now. The same event again only updates its result. */
export async function savePayment(
  tx: Tx,
  orderId: string,
  provider: string,
  currency: string,
  p: ChannelOrder["payments"][number],
) {
  await tx`insert into order_payments (order_id, provider, external_id, kind, status, currency, amount_minor, method, message, processed_at)
    values (${orderId}, ${provider}, ${p.externalId}, ${p.kind}, ${p.status}, ${currency}, ${p.amount}, ${p.method}, ${p.message}, ${p.processedAt})
    on conflict (provider, external_id) do update set status = excluded.status, message = excluded.message`;
}
/** Ties an order to the checkout it came from. Ours or not is decided by the number alone, so a made-up one is ignored. */
export async function closeCheckout(tx: Tx, id: string, orderId: string, paid: boolean) {
  await tx`update checkouts set order_id = coalesce(order_id, ${orderId}), status = case when ${paid} then 'paid' else status end, error = ''
    where id::text = ${id} and (order_id is null or order_id = ${orderId})`;
}
/** Adds one to this hour and gives the new count, in one step. */
export async function countVisit(tx: Tx, bucket: string): Promise<number> {
  const [row] = await tx<
    { count: number }[]
  >`insert into visitor_requests (bucket, hour) values (${bucket}, date_trunc('hour', now())) on conflict (bucket, hour) do update set count = visitor_requests.count + 1 returning count`;
  return row!.count;
}
/** Closes checkouts nobody finished, and forgets old counts and old links. */
export async function sweep(tx: Tx) {
  const closed =
    await tx`update checkouts set status = 'expired' where status in ('open','failed') and expires_at < now()`;
  await tx`delete from visitor_requests where hour < now() - interval '2 days'`;
  await tx`delete from order_links where expires_at < now()`;
  return closed.count;
}
/** An order by the number the customer has, ours or Shopify's, with or without the #. */
export async function orderOf(tx: Tx, number: string, email: string) {
  const [row] = await tx<{ id: string; number: string; external_name: string; email: string }[]>`
    select o.id, o.number, o.external_name, c.email from orders o join customers c on c.id = o.customer_id
    where lower(c.email) = ${email.toLowerCase()} and (upper(o.number) = ${number.toUpperCase()} or ltrim(o.external_name, '#') = ${number.replace(/^#/, "")})
    order by o.placed_at desc limit 1`;
  return row ?? null;
}
