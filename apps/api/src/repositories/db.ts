import { AsyncLocalStorage } from "node:async_hooks";
import postgres from "postgres";
import { env } from "@/config/env";
import type { Actor } from "@alankara/shared/types/actor";

export type Tx = postgres.TransactionSql<{ bigint: number; date: string }>;
type Sql = postgres.Sql<{ bigint: number; date: string }>;
const holder = globalThis as unknown as { alankaraSql?: Sql };

export function database(): Sql {
  return (holder.alankaraSql ??= postgres(env().DATABASE_URL, {
    prepare: false, // works with Supabase's transaction pooler
    max: process.env.VERCEL ? 3 : 15,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    types: {
      bigint: { to: 20, from: [20], parse: Number, serialize: String },
      date: { to: 1082, from: [1082], parse: (v: string) => v, serialize: (v: string) => v },
    },
  }) as unknown as Sql);
}
/** Everything written inside is marked as part of this batch of sample data, so that it can be found and removed. */
const sample = new AsyncLocalStorage<string>();
export const inBatch = <T>(batchId: string, fn: () => Promise<T>): Promise<T> => sample.run(batchId, fn);
export const batchNow = () => sample.getStore() ?? "";
/** Runs a change in one transaction, stamped with who made it. Services must check permission first. */
export function write<T>(actor: Actor, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return database().begin(async (tx) => {
    await tx`select set_config('app.actor_id', ${actor.userId ?? ""}, true), set_config('app.actor_label', ${actor.label}, true), set_config('app.demo_batch', ${batchNow()}, true)`;
    return fn(tx as Tx);
  }) as Promise<T>;
}
/** One question that no row level security needs to answer, without the extra trips of a transaction. */
export const ask = <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => fn(database() as unknown as Tx);
/** Runs a read as the signed-in person, so the database's row level security decides what they see. */
export function read<T>(actor: Actor, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return database().begin("read only", async (tx) => {
    if (!actor.system) {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: actor.userId, role: "authenticated" })}, true), set_config('role', 'authenticated', true)`;
    }
    return fn(tx as Tx);
  }) as Promise<T>;
}
/** Runs a read for a visitor of the website. This role can read the `site` views and nothing else. */
export function readPublic<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return database().begin("read only", async (tx) => {
    await tx`select set_config('role', 'storefront', true)`;
    return fn(tx as Tx);
  }) as Promise<T>;
}
