import type { Row } from "./base";
import type { Tx } from "./db";
import { timezone } from "@alankara/shared/utilities/dates";

type Client = Row<"api_clients">;
/** The last day ends one second before midnight in the business time zone, so the screen shows that same day. */
export async function add(
  tx: Tx,
  c: Pick<Client, "id" | "user_id" | "name" | "scopes" | "key_hash" | "key_prefix" | "requests_per_minute"> & {
    expires_on: string | null;
    created_by: string | null;
  },
) {
  await tx`insert into api_clients (id, user_id, name, scopes, key_hash, key_prefix, requests_per_minute, expires_at, created_by)
    values (${c.id}, ${c.user_id}, ${c.name}, ${c.scopes}, ${c.key_hash}, ${c.key_prefix}, ${c.requests_per_minute}, (${c.expires_on}::date + time '23:59:59') at time zone ${timezone()}, ${c.created_by})`;
}
/** Only a key that works right now. */
export async function byHash(tx: Tx, hash: string) {
  const [row] = await tx<
    Client[]
  >`select * from api_clients where key_hash = ${hash} and revoked_at is null and (expires_at is null or expires_at > now())`;
  return row ?? null;
}
/** Adds one to this minute and gives the new count, in one step, so requests sent together are all counted. */
export async function count(tx: Tx, id: string): Promise<number> {
  const [row] = await tx<
    { requests: number }[]
  >`insert into api_usage (client_id, minute, requests) values (${id}, date_trunc('minute', now()), 1) on conflict (client_id, minute) do update set requests = api_usage.requests + 1 returning requests`;
  if (row!.requests === 1) {
    await tx`update api_clients set last_used_at = now() where id = ${id}`;
    await tx`delete from api_usage where client_id = ${id} and minute < now() - interval '7 days'`;
  }
  return row!.requests;
}
/** For administrators, so it runs without the key hash, which nobody may read. */
export const all = async (tx: Tx) => [
  ...(await tx<
    (Omit<Client, "key_hash"> & { roles: string[] })[]
  >`select c.id, c.user_id, c.name, c.scopes, c.key_prefix, c.requests_per_minute, c.expires_at, c.last_used_at, c.revoked_at, c.created_by, c.created_at,
    coalesce((select array_agg(r.role order by r.role) from staff_roles r where r.user_id = c.user_id), '{}') as roles from api_clients c order by c.revoked_at is not null, c.name, c.id`),
];
