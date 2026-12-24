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
  await tx`update purchase_orders set total_minor = (select coalesce(sum(quantity * unit_cost_minor), 0) from po_lines where purchase_order_id = ${poId}) where id = ${poId}`;
}
export async function unbilledOrOpen(tx: Tx, poId: string): Promise<boolean> {
  const [row] = await tx<
    { open: boolean }[]
  >`select exists (select 1 from po_lines where purchase_order_id = ${poId} and accepted > billed) or exists (select 1 from supplier_bills where purchase_order_id = ${poId} and status not in ('paid','rejected')) as open`;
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
};
/** Everything received from one shipment, with the order price and rate it was bought at. */
export async function shipmentLots(tx: Tx, shipmentId: string) {
  return [
    ...(await tx<
      (ShipmentLot & { lot_id: string | null })[]
    >`select l.id as lot_id, rl.variant_id, rl.po_line_id, v.sku, rl.accepted, rl.damaged + rl.rejected + rl.missing as lost, pl.unit_cost_minor, po.fx_rate, v.weight_g
    from receipt_lines rl join receipts r on r.id = rl.receipt_id join po_lines pl on pl.id = rl.po_line_id join purchase_orders po on po.id = pl.purchase_order_id join variants v on v.id = rl.variant_id left join lots l on l.receipt_line_id = rl.id
    where r.shipment_id = ${shipmentId} order by r.created_at, rl.id`),
  ];
}
export async function supersedeEstimates(tx: Tx, shipmentId: string) {
  await tx`update landed_cost_runs set status = 'superseded' where shipment_id = ${shipmentId} and status = 'estimated'`;
}
export type PoLine = Row<"po_lines">;
