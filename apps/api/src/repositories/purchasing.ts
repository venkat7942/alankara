import type { Row } from "./base";
import type { Tx } from "./db";

export async function upsertSupplierProduct(
  tx: Tx,
  v: {
    supplier_id: string;
    variant_id: string;
    supplier_sku: string;
    currency: string;
    unit_cost_minor: number;
    moq: number;
    lead_time_days: number;
  },
) {
  await tx`insert into supplier_products ${tx(v)} on conflict (supplier_id, variant_id) do update set supplier_sku = coalesce(nullif(excluded.supplier_sku, ''), supplier_products.supplier_sku), currency = excluded.currency, unit_cost_minor = excluded.unit_cost_minor, moq = excluded.moq, lead_time_days = excluded.lead_time_days, updated_at = now()`;
}
/** Product photos point at the same stored files as the proposal's photos. */
export async function copyProposalImages(tx: Tx, proposalId: string, productId: string) {
  await tx`update documents set owner_type = 'product', owner_id = ${productId}, sort = sort where owner_type = 'proposal' and owner_id = ${proposalId} and kind = 'photo' and uploaded`;
}
export async function variantWithProduct(tx: Tx, variantId: string, supplierId: string) {
  const [row] = await tx<
    { title: string; name: string; supplier_sku: string | null }[]
  >`select v.title, p.name, sp.supplier_sku from variants v join products p on p.id = v.product_id left join supplier_products sp on sp.variant_id = v.id and sp.supplier_id = ${supplierId} where v.id = ${variantId}`;
  return row ?? null;
}
export async function deleteDraftLines(tx: Tx, poId: string) {
  await tx`delete from po_lines where purchase_order_id = ${poId}`;
}
export async function shrinkToShipped(tx: Tx, poId: string) {
  await tx`delete from po_lines where purchase_order_id = ${poId} and shipped = 0 and billed = 0`;
  await tx`update po_lines set quantity = shipped where purchase_order_id = ${poId} and shipped > 0`;
  // Tax shrinks in the same proportion as the goods.
  await tx`update purchase_orders o set tax_cost_minor = n.cost, tax_recoverable_minor = n.back, total_minor = case when o.kind = 'replacement' then 0 else n.goods + n.cost + n.back end
    from (select g.goods, round(p.tax_cost_minor * g.goods / greatest(p.total_minor - p.tax_cost_minor - p.tax_recoverable_minor, 1)::numeric)::int8 as cost,
        round(p.tax_recoverable_minor * g.goods / greatest(p.total_minor - p.tax_cost_minor - p.tax_recoverable_minor, 1)::numeric)::int8 as back
      from purchase_orders p, (select coalesce(sum(quantity * unit_cost_minor), 0)::int8 as goods from po_lines where purchase_order_id = ${poId}) g where p.id = ${poId}) n
    where o.id = ${poId}`;
}
export async function unbilledOrOpen(tx: Tx, poId: string): Promise<boolean> {
  const [row] = await tx<
    { open: boolean }[]
  >`select exists (select 1 from po_lines l join purchase_orders o on o.id = l.purchase_order_id where l.purchase_order_id = ${poId} and l.accepted > l.billed and o.kind <> 'replacement') or exists (select 1 from supplier_bills where purchase_order_id = ${poId} and status not in ('paid','rejected')) as open`;
  return row!.open;
}
export async function setCompliance(tx: Tx, shipmentId: string, status: string, notes: string, by: string | null) {
  await tx`insert into shipment_compliance (shipment_id, status, notes, reviewed_by, reviewed_at) values (${shipmentId}, ${status}, ${notes}, ${by}, now()) on conflict (shipment_id) do update set status = excluded.status, notes = excluded.notes, reviewed_by = excluded.reviewed_by, reviewed_at = now()`;
}
/** Units on this order line that other live bills already claim. */
export async function billedElsewhere(tx: Tx, poLineId: string, billId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(l.quantity), 0)::int as n from supplier_bill_lines l join supplier_bills b on b.id = l.bill_id where l.po_line_id = ${poLineId} and b.id <> ${billId} and b.status in ('matched','approved','partially_paid','paid')`;
  return row!.n;
}
export async function supersedeOpen(tx: Tx, billId: string) {
  await tx`update match_exceptions set status = 'superseded' where bill_id = ${billId} and status = 'open' and credit_id is null`;
}
export async function billsWaiting(tx: Tx, poIds: string[]) {
  return [
    ...(await tx<
      { id: string }[]
    >`select id from supplier_bills where purchase_order_id = any(${poIds}) and status in ('submitted','on_hold') order by created_at`),
  ].map((r) => r.id);
}
/** Advances on an order that are not yet used against a bill. */
export async function freeAdvances(tx: Tx, poId: string) {
  const rows = await tx<
    { id: string; free: number; fx_rate: string; paid_on: string }[]
  >`select p.id, p.amount_minor - coalesce((select sum(a.amount_minor) from payment_allocations a where a.payment_id = p.id), 0)::int8 as free, p.fx_rate, p.paid_on
    from supplier_payments p where p.purchase_order_id = ${poId} and p.kind = 'advance' order by p.paid_on, p.created_at`;
  return rows.filter((r) => r.free > 0);
}
export async function advancesTotal(tx: Tx, poId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(amount_minor), 0)::int8 as n from supplier_payments where purchase_order_id = ${poId} and kind = 'advance'`;
  return row!.n;
}
export async function returnedSoFar(tx: Tx, poLineId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(l.quantity), 0)::int as n from supplier_return_lines l join supplier_returns r on r.id = l.return_id where l.po_line_id = ${poLineId} and r.status <> 'cancelled'`;
  return row!.n;
}
export type ShipmentLot = {
  lot_id: string;
  variant_id: string;
  po_line_id: string;
  sku: string;
  accepted: number;
  lost: number;
  unit_cost_minor: number;
  fx_rate: string;
  weight_g: number;
  /** Tax you cannot claim back on this order, shared by value over its goods. */
  tax_cost_minor?: number;
  goods_minor?: number;
};
/** Everything received from one shipment, with the order price and rate it was bought at. */
export async function shipmentLots(tx: Tx, shipmentId: string) {
  return [
    ...(await tx<
      (ShipmentLot & { lot_id: string | null })[]
    >`select l.id as lot_id, rl.variant_id, rl.po_line_id, v.sku, rl.accepted, rl.damaged + rl.rejected + rl.missing - coalesce((select sum(d.quantity) from supplier_disputes d where d.receipt_line_id = rl.id and d.outcome = 'replacement'), 0)::int as lost, pl.unit_cost_minor, po.fx_rate, v.weight_g, po.tax_cost_minor, po.total_minor - po.tax_cost_minor - po.tax_recoverable_minor as goods_minor
    from receipt_lines rl join receipts r on r.id = rl.receipt_id join po_lines pl on pl.id = rl.po_line_id join purchase_orders po on po.id = pl.purchase_order_id join variants v on v.id = rl.variant_id left join lots l on l.receipt_line_id = rl.id
    where r.shipment_id = ${shipmentId} order by r.created_at, rl.id`),
  ];
}
export async function supersedeEstimates(tx: Tx, shipmentId: string) {
  await tx`update landed_cost_runs set status = 'superseded' where shipment_id = ${shipmentId} and status = 'estimated'`;
}
export type PoLine = Row<"po_lines">;

/** Credits of a supplier that are approved and not used up. */
export async function freeCredits(tx: Tx, where: { supplier: string; currency?: string }) {
  const rows = await tx<
    { id: string; number: string; bill_number: string; currency: string; fx_rate: string; free: number }[]
  >`select c.id, c.number, b.number as bill_number, c.currency, b.fx_rate, c.amount_minor - coalesce((select sum(u.amount_minor) from supplier_credit_uses u where u.credit_id = c.id), 0)::int8 as free
    from supplier_credits c join supplier_bills b on b.id = c.bill_id where c.supplier_id = ${where.supplier} and c.status = 'approved' ${where.currency ? tx`and c.currency = ${where.currency}` : tx``} order by c.approved_at, c.id`;
  return rows.filter((r) => r.free > 0);
}
/** Damaged, rejected and missing units of an order line that no dispute covers yet, by count. */
/** Running orders with a payment schedule and no approved bill, oldest first. */
export const withTerms = async (tx: Tx) => [
  ...(await tx<
    Row<"purchase_orders">[]
  >`select o.* from purchase_orders o where o.kind <> 'replacement' and o.status in ('accepted','in_procurement','ready_to_ship','shipped','partially_received','received') and exists (select 1 from payment_terms t where t.purchase_order_id = o.id) and not exists (select 1 from supplier_bills b where b.purchase_order_id = o.id and b.status in ('approved','partially_paid','paid')) order by o.created_at`),
];
export async function undisputed(tx: Tx, poLineId: string) {
  return [
    ...(await tx<
      { id: string; free: number }[]
    >`select rl.id, (rl.damaged + rl.rejected + rl.missing - coalesce((select sum(d.quantity) from supplier_disputes d where d.receipt_line_id = rl.id), 0))::int as free
      from receipt_lines rl join receipts r on r.id = rl.receipt_id where rl.po_line_id = ${poLineId} order by r.created_at, rl.id`),
  ].filter((r) => r.free > 0);
}
export async function replacedUnits(tx: Tx, poLineId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(quantity), 0)::int as n from supplier_disputes where po_line_id = ${poLineId} and outcome = 'replacement'`;
  return row!.n;
}
/** Live bills that charge this order line, newest first. */
export async function billsFor(tx: Tx, poLineId: string) {
  return [
    ...(await tx<
      { id: string; quantity: number; unit_cost_minor: number }[]
    >`select b.id, l.quantity, l.unit_cost_minor from supplier_bill_lines l join supplier_bills b on b.id = l.bill_id where l.po_line_id = ${poLineId} and b.status <> 'rejected' order by b.created_at desc, b.id`),
  ];
}
/** Other charges that live bills of the order already claim. */
export async function chargesElsewhere(tx: Tx, poId: string, billId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(other_charges_minor), 0)::int8 as n from supplier_bills where purchase_order_id = ${poId} and id <> ${billId} and status in ('matched','approved','partially_paid','paid')`;
  return row!.n;
}
/** When each moment of a payment schedule was first reached, and what was already paid or credited on the order. */
export async function orderMoney(tx: Tx, poId: string) {
  const [row] = await tx<
    {
      confirmed: Date | null;
      dispatched: Date | null;
      delivered: Date | null;
      inspected: Date | null;
      paid: number;
      credited: number;
    }[]
  >`select
      (select min(created_at) from status_history where entity_type = 'purchase_order' and entity_id = ${poId} and to_status = 'accepted') as confirmed,
      (select min(h.dispatched_at) from shipments h join shipment_lines l on l.shipment_id = h.id join po_lines p on p.id = l.po_line_id where p.purchase_order_id = ${poId} and h.status <> 'cancelled') as dispatched,
      (select min(h.delivered_at) from shipments h join shipment_lines l on l.shipment_id = h.id join po_lines p on p.id = l.po_line_id where p.purchase_order_id = ${poId} and h.status <> 'cancelled') as delivered,
      (select min(created_at) from status_history where entity_type = 'purchase_order' and entity_id = ${poId} and to_status = 'received') as inspected,
      (select coalesce(sum(amount_minor), 0)::int8 from supplier_payments where purchase_order_id = ${poId}) as paid,
      (select coalesce(sum(credited_minor), 0)::int8 from supplier_bills where purchase_order_id = ${poId} and status <> 'rejected') as credited`;
  return row!;
}
export async function moveDocuments(tx: Tx, from: { type: string; id: string }, to: { type: string; id: string }) {
  await tx`update documents set owner_type = ${to.type}, owner_id = ${to.id} where owner_type = ${from.type} and owner_id = ${from.id}`;
}
/** Orders in a shipment whose price already includes this kind of cost. */
export async function termsInShipment(tx: Tx, shipmentId: string) {
  return [
    ...(await tx<
      { number: string; incoterm: string }[]
    >`select distinct o.number, o.incoterm from shipment_lines l join po_lines p on p.id = l.po_line_id join purchase_orders o on o.id = p.purchase_order_id where l.shipment_id = ${shipmentId} and o.incoterm <> '' order by o.number`),
  ];
}
