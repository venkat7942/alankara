import type { Tx } from "./db";

/** Holds the stock row for a product in a warehouse. Every reservation and sale takes this lock first. */
export async function lockStock(tx: Tx, variantId: string, warehouseId: string) {
  await tx`insert into variant_stock (variant_id, warehouse_id) values (${variantId}, ${warehouseId}) on conflict do nothing`;
  const [row] = await tx<
    { on_hand: number; reserved: number; available: number }[]
  >`select on_hand, reserved, available from variant_stock where variant_id = ${variantId} and warehouse_id = ${warehouseId} for update`;
  return row!;
}
export type LotStock = { lot_id: string; bin_id: string; on_hand: number; unit_cost_minor: string };
/** Oldest lots first. */
export async function fifo(tx: Tx, variantId: string, warehouseId: string, binId: string | null = null) {
  return [
    ...(await tx<
      LotStock[]
    >`select s.lot_id, s.bin_id, s.on_hand, l.unit_cost_minor from lot_stock s join lots l on l.id = s.lot_id join bins b on b.id = s.bin_id
    where l.variant_id = ${variantId} and b.warehouse_id = ${warehouseId} and s.on_hand > 0 ${binId ? tx`and s.bin_id = ${binId}` : tx``} order by l.received_at, l.id, s.bin_id for update of s`),
  ];
}
export type Movement = {
  idempotency_key: string;
  variant_id: string;
  warehouse_id: string;
  bin_id: string;
  lot_id: string;
  quantity: number;
  type: string;
  unit_cost_minor: string;
  reference_type: string;
  reference_id: string | null;
  reason?: string;
  actor_id: string | null;
};
/** Adds to the ledger. The same key twice is ignored, so a retry can never move stock again. */
export async function move(tx: Tx, m: Movement): Promise<boolean> {
  const rows =
    await tx`insert into inventory_movements ${tx({ ...m, reason: m.reason ?? "" })} on conflict (idempotency_key) do nothing returning id`;
  return rows.length === 1;
}
export async function availableTotal(tx: Tx, variantId: string, warehouseId: string) {
  const [row] = await tx<
    { available: number }[]
  >`select available from variant_stock where variant_id = ${variantId} and warehouse_id = ${warehouseId}`;
  return row?.available ?? 0;
}
/** Open order lines that are still short of stock, oldest order first. */
export async function shortReservations(tx: Tx, variantId: string, warehouseId: string) {
  return [
    ...(await tx<
      { id: string; quantity: number; wanted: number; order_id: string }[]
    >`select r.id, r.quantity, r.wanted, l.order_id from reservations r join order_lines l on l.id = r.order_line_id join orders o on o.id = l.order_id
    where r.variant_id = ${variantId} and r.warehouse_id = ${warehouseId} and r.quantity < r.wanted order by o.placed_at, r.id for update of r`),
  ];
}
export async function expiredHolds(tx: Tx) {
  return [
    ...(await tx<
      { order_id: string }[]
    >`select distinct l.order_id from reservations r join order_lines l on l.id = r.order_line_id join orders o on o.id = l.order_id where r.expires_at < now() and r.quantity > 0 and o.payment_status = 'pending' and o.status in ('received','payment_pending') limit 100`),
  ].map((r) => r.order_id);
}
export async function setLotCost(tx: Tx, lotId: string, cost: string, status: string) {
  await tx`update lots set unit_cost_minor = ${cost}, cost_status = ${status} where id = ${lotId}`;
}
export async function lotOnHand(tx: Tx, lotId: string) {
  const [row] = await tx<
    { n: number }[]
  >`select coalesce(sum(on_hand), 0)::int as n from lot_stock where lot_id = ${lotId}`;
  return row!.n;
}
/** Average cost of what is on the shelf now, or the newest lot when the shelf is empty. */
export async function currentCost(tx: Tx, variantId: string) {
  const [row] = await tx<
    { cost: string | null; final: boolean | null }[]
  >`with l as (select l.*, coalesce((select sum(on_hand) from lot_stock s where s.lot_id = l.id), 0) as qty from lots l where variant_id = ${variantId})
    select coalesce(sum(unit_cost_minor * qty) / nullif(sum(qty), 0), (select unit_cost_minor from l order by received_at desc limit 1))::numeric(16,4) as cost, bool_and(cost_status = 'final') filter (where qty > 0) as final from l`;
  return { cost: row?.cost ?? null, final: row?.final ?? false };
}
