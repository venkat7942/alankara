import type { Row } from "./base";
import type { Tx } from "./db";

type Queue = "outbox" | "financial_events" | "webhook_inbox";
/** Takes a few due items and holds them for two minutes. A crashed worker's items become due again by themselves. */
export async function claim<T extends Queue>(tx: Tx, table: T, limit: number, destination?: string): Promise<Row<T>[]> {
  const busy = table === "webhook_inbox" ? "processing" : "sending";
  const rows =
    await tx`update ${tx(table)} set status = ${busy}, locked_until = now() + interval '2 minutes' where id in (
    select id from ${tx(table)} where ((status in ('pending','failed') and next_attempt_at <= now()) or (status = ${busy} and locked_until < now())) ${destination ? tx`and destination = ${destination}` : tx``}
    order by created_at, id limit ${limit} for update skip locked) returning *`;
  return ([...rows] as unknown as Row<T>[]).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
}
const MAX = 10;
const wait = (tx: Tx, attempts: number) => tx`now() + make_interval(secs => ${Math.min(6 * 3600, 30 * 2 ** attempts)})`;
export async function delivered(tx: Tx, table: "outbox" | "financial_events", id: string, reference: string) {
  await tx`update ${tx(table)} set status = 'delivered', delivered_at = now(), locked_until = null, ${tx(table === "outbox" ? "external_reference" : "books_reference")} = ${reference} where id = ${id}`;
}
export async function failed(
  tx: Tx,
  table: "outbox" | "financial_events",
  id: string,
  attempts: number,
  message: string,
  retryable: boolean,
) {
  const n = attempts + 1;
  await tx`update ${tx(table)} set status = ${!retryable || n >= MAX ? "dead" : "failed"}, ${tx(table === "outbox" ? "attempts" : "retry_count")} = ${n}, locked_until = null, next_attempt_at = ${wait(tx, n)}, error_history = error_history || ${tx.json([{ at: new Date().toISOString(), message }])} where id = ${id}`;
}
export async function webhookDone(tx: Tx, id: string, status: "processed" | "ignored") {
  await tx`update webhook_inbox set status = ${status}, processed_at = now(), locked_until = null, last_error = '' where id = ${id}`;
}
export async function webhookFailed(tx: Tx, id: string, attempts: number, message: string) {
  const n = attempts + 1;
  await tx`update webhook_inbox set status = ${n >= MAX ? "dead" : "failed"}, attempts = ${n}, last_error = ${message}, locked_until = null, next_attempt_at = ${wait(tx, n)} where id = ${id}`;
}
export async function requeue(tx: Tx, table: Queue, id: string): Promise<boolean> {
  const rows =
    await tx`update ${tx(table)} set status = 'pending', next_attempt_at = now(), locked_until = null where id = ${id} and status in ('failed','dead') returning id`;
  return rows.length === 1;
}
export async function requeueAll(tx: Tx, table: Queue): Promise<number> {
  return (
    await tx`update ${tx(table)} set status = 'pending', next_attempt_at = now(), locked_until = null where status in ('failed','dead') returning id`
  ).length;
}
export async function saveMapping(
  tx: Tx,
  provider: string,
  entity: string,
  internalId: string,
  externalId: string,
  data: object = {},
) {
  await tx`delete from integration_mappings where provider = ${provider} and entity = ${entity} and external_id = ${externalId} and internal_id <> ${internalId}`;
  await tx`insert into integration_mappings (provider, entity, internal_id, external_id, data, synced_at) values (${provider}, ${entity}, ${internalId}, ${externalId}, ${tx.json(data as never)}, now())
    on conflict (provider, entity, internal_id) do update set external_id = excluded.external_id, data = integration_mappings.data || excluded.data, synced_at = now()`;
}
export async function dropMappings(tx: Tx, provider: string, productId: string) {
  await tx`delete from integration_mappings where provider = ${provider} and (internal_id = ${productId} or (entity in ('variant','inventory_item') and internal_id in (select id from variants where product_id = ${productId})))`;
}
export async function lastGoodRun(tx: Tx, provider: string, job: string): Promise<Date | null> {
  const [row] = await tx<
    { at: Date }[]
  >`select started_at as at from sync_runs where provider = ${provider} and job = ${job} and ok order by started_at desc limit 1`;
  return row?.at ?? null;
}
export async function mappedStock(tx: Tx) {
  return [
    ...(await tx<
      { variant_id: string; sku: string; external_id: string }[]
    >`select m.internal_id as variant_id, v.sku, m.external_id from integration_mappings m join variants v on v.id = m.internal_id where m.provider = 'shopify' and m.entity = 'inventory_item' order by v.sku`),
  ];
}
