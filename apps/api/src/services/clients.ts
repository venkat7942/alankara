import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createHiddenLogin, removeLogin } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import * as repo from "@/repositories/clients";
import * as common from "@/repositories/common";
import { read, write } from "@/repositories/db";
import { SYSTEM, type Actor, type Role } from "@alankara/shared/types/actor";
import { AppError, conflict, invalid } from "@/utilities/errors";
import { CLIENT_EMAILS, loadActor } from "./admin";
import { audit, requireRole, today } from "./common";

const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const newKey = () => {
  const key = `ak_${randomBytes(32).toString("base64url")}`;
  return { key, key_hash: hash(key), key_prefix: key.slice(0, 9) };
};
export type Client = { id: string; actor: Actor; scopes: string[]; perMinute: number };

export const list = (actor: Actor) => read(actor, (tx) => repo.all(tx));
/** The key is in this answer and nowhere else. We keep only its hash. */
export async function create(
  actor: Actor,
  input: { name: string; roles: Role[]; scopes: string[]; requests_per_minute: number; expires_on: string | null },
) {
  requireRole(actor);
  if (input.roles.includes("admin")) throw invalid("An API client can never be an administrator.");
  if (input.expires_on && input.expires_on < today()) throw invalid("Choose a day in the future.");
  const id = randomUUID(),
    email = `client-${id}${CLIENT_EMAILS}`,
    userId = await createHiddenLogin(email),
    { key, ...stored } = newKey();
  try {
    await write(actor, async (tx) => {
      await common.upsertProfile(tx, userId, email, `${input.name} (API)`);
      await common.replaceRoles(tx, userId, input.roles, actor.userId);
      await repo.add(tx, { ...input, ...stored, id, user_id: userId, created_by: actor.userId });
      await audit(tx, actor, "api_client.created", "api_client", id, input);
    });
  } catch (e) {
    await removeLogin(userId);
    throw e;
  }
  return { id, key };
}
export function replaceKey(actor: Actor, id: string) {
  requireRole(actor);
  return write(actor, async (tx) => {
    const client = await base.lock(tx, "api_clients", id);
    if (client.revoked_at) throw conflict("This client is turned off. Add a new one.");
    if (client.expires_at && client.expires_at <= new Date()) throw conflict("This client has expired. Add a new one.");
    const { key, ...stored } = newKey();
    await base.update(tx, "api_clients", id, stored);
    await audit(tx, actor, "api_client.key_replaced", "api_client", id, { name: client.name });
    return { id, key };
  });
}
export function disable(actor: Actor, id: string) {
  requireRole(actor);
  return write(actor, async (tx) => {
    const client = await base.lock(tx, "api_clients", id);
    if (client.revoked_at) return { ok: true };
    await base.update(tx, "api_clients", id, { revoked_at: new Date() });
    await common.setProfileActive(tx, client.user_id, false);
    await audit(tx, actor, "api_client.disabled", "api_client", id, { name: client.name });
    return { ok: true };
  });
}
/** Asked again on every request, so a key stops working at once. */
export async function clientByKey(key: string): Promise<Client | null> {
  if (!/^ak_[A-Za-z0-9_-]{43}$/.test(key)) return null;
  const row = await read(SYSTEM, (tx) => repo.byHash(tx, hash(key))),
    actor = row && (await loadActor(row.user_id, ""));
  return row && actor ? { id: row.id, actor, scopes: row.scopes, perMinute: row.requests_per_minute } : null;
}
export async function countRequest(client: Client) {
  if ((await write(SYSTEM, (tx) => repo.count(tx, client.id))) > client.perMinute)
    throw new AppError(429, "too_many", `This key may send ${client.perMinute} requests a minute. Wait and try again.`);
}
