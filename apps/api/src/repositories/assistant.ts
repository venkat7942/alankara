import type { Row } from "./base";
import type { Tx } from "./db";

/** The newest messages of a conversation, oldest first. */
export async function lastMessages(tx: Tx, conversation: string, most: number) {
  const rows = await tx<Row<"assistant_messages">[]>`
    select * from assistant_messages where conversation_id = ${conversation} order by seq desc limit ${most}`;
  return [...rows].reverse();
}
/** Takes a card for doing. Only one of two clicks gets it, and only with the values the person saw. */
export async function claim(tx: Tx, id: string, fingerprint: string) {
  const [row] = await tx<Row<"assistant_actions">[]>`
    update assistant_actions set status = 'running', confirmed_at = now(), error_category = ''
    where id = ${id} and status in ('proposed','failed') and fingerprint = ${fingerprint} returning *`;
  return row ?? null;
}
/** Older open cards about the same thing. A corrected card takes their place, so only one can be confirmed. */
export async function supersede(
  tx: Tx,
  conversation: string,
  by: { id: string; action: string; draft: string | null; entity: [string, string] | null; replaces: string | null },
) {
  await tx`
    update assistant_actions set status = 'cancelled', finished_at = now()
    where conversation_id = ${conversation} and id <> ${by.id} and status in ('proposed','failed') and level in ('change','high')
      and (id = ${by.replaces} or (action = ${by.action} and (
        draft_id = ${by.draft} or (entity_type = ${by.entity?.[0] ?? null} and entity_id = ${by.entity?.[1] ?? null}))))`;
}
export async function monthTokens(tx: Tx): Promise<number> {
  const [row] =
    await tx`select coalesce(sum(input_tokens + output_tokens), 0)::bigint as n from assistant_requests where at >= date_trunc('month', now())`;
  return Number(row!.n);
}
export async function usage(tx: Tx) {
  const [row] = await tx<{ tokens: number; requests: number; failed: number; actions: number }[]>`
    select coalesce(sum(input_tokens + output_tokens), 0)::bigint as tokens, count(*)::int as requests,
      (count(*) filter (where outcome in ('failed','limit')))::int as failed, coalesce(sum(actions), 0)::int as actions
    from assistant_requests where at >= date_trunc('month', now())`;
  return row!;
}
/** What was proposed or done lately. Looking things up is counted, not listed. */
export async function done(tx: Tx, user: string | null) {
  const rows = await tx<Row<"assistant_actions">[]>`
    select * from assistant_actions where level in ('change','high') ${user ? tx`and user_id = ${user}` : tx``}
    order by created_at desc limit 20`;
  return [...rows];
}
/** Removes conversations with their files, and empties what their actions held. The list of what was done stays. */
export async function forget(tx: Tx, match: { id: string } | { olderThanDays: number }): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    select id from assistant_conversations where ${
      "id" in match ? tx`id = ${match.id}` : tx`updated_at < now() - make_interval(days => ${match.olderThanDays})`
    } for update`;
  if (!rows.length) return [];
  const all = rows.map((r) => r.id);
  await tx`update assistant_actions set status = 'cancelled', finished_at = now() where conversation_id = any(${all}) and status = 'proposed'`;
  await tx`update assistant_actions set input = '{}', card = '{}' where conversation_id = any(${all})`;
  const files = await tx<{ path: string }[]>`
    delete from documents where owner_type = 'conversation' and owner_id = any(${all}) returning path`;
  await tx`delete from assistant_conversations where id = any(${all})`;
  return files.map((f) => f.path);
}
