import { handle } from "@/middleware/handler";
import type { Actor } from "@alankara/shared/types/actor";
import type { World } from "./setup";
/** One GET through the whole API, as this person. */
export async function get(actor: Actor | null, path: string) {
  const url = new URL(`http://localhost:3000/api/v1${path}`);
  const r = await handle(
    new Request(url, { headers: actor ? { Authorization: "Bearer test" } : {} }),
    url.pathname.split("/").slice(3),
    async () => actor,
  );
  const body = await r.json();
  // The tests read deep into many shapes.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: r.status, data: body.data as any, error: body.error };
}
/** The oldest record of each table that a supplier can already see, by path name. */
export async function ids(w: World, tables: Record<string, string>) {
  const found: Record<string, string> = {};
  for (const [name, table] of Object.entries(tables))
    found[name] = (await w.sql`select id from ${w.sql(table)} order by created_at limit 1`)[0]!.id;
  return found;
}
