import "server-only";
import { notFound, redirect } from "next/navigation";
import type { Answer, ReadPath } from "@/dto/answers";
import { handle } from "@/middleware/handler";

type Value = string | number | null | undefined;
type Asked = { id?: string; query?: Record<string, Value | string[]> };
/** One call to the API, as the person whose page this is. The only way a screen gets data. */
export async function call(method: string, path: string, body?: unknown) {
  const url = new URL(`http://api.internal/api/v1${path}`);
  const r = await handle(
    new Request(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }),
    url.pathname.split("/").slice(3),
  );
  return { status: r.status, body: await r.json() };
}
async function get<P extends ReadPath>(path: P, { id, query = {} }: Asked = {}): Promise<Answer<P>> {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) => (v == null || v === "" ? [] : [[k, String(v)]])),
  );
  const r = await call("GET", `${path.replace(":id", encodeURIComponent(id ?? ""))}?${search}`);
  if (r.status === 401) redirect("/login");
  if (r.status === 403 || r.status === 404) notFound();
  if (r.status !== 200) throw new Error(`${path}: ${r.body.error?.message}`);
  return r.body.data;
}
export const api = { get };
