import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
export const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/postgres";
/** Builds an empty database from the real migrations and returns its address. */
export async function freshDatabase(name: string): Promise<string> {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error("bad name");
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const sql = postgres(url.href, { max: 1, onnotice: () => {} });
  for (const f of [
    "tests/support/supabase-stub.sql",
    ...readdirSync("supabase/migrations")
      .sort()
      .map((x) => `supabase/migrations/${x}`),
  ])
    await sql.unsafe(readFileSync(f, "utf8"));
  await sql.end();
  return url.href;
}
