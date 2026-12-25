import "server-only";
import { notFound, redirect } from "next/navigation";
import type { Answer, ReadPath } from "@alankara/shared/dto/answers";
import { token } from "./session";

type Value = string | number | null | undefined;
type Asked = { id?: string; entity?: string; key?: string; query?: Record<string, Value | string[]> };
/** The API's address, on the server only. */
export const apiUrl = () => {
  const url = process.env.API_URL?.trim().replace(/\/+$/, "");
  if (!url) throw new Error("API_URL is not set.");
  return url;
};
/** One call to the API. */
export async function call(method: string, path: string, { token, body }: { token?: string; body?: unknown } = {}) {
  const r = await fetch(`${apiUrl()}/api/v1${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  return { status: r.status, body: await r.json() };
}
async function get<P extends ReadPath>(path: P, { id, entity, key, query = {} }: Asked = {}): Promise<Answer<P>> {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([k, v]) => (v == null || v === "" ? [] : [[k, String(v)]])),
  );
  const r = await call(
    "GET",
    `${path
      .replace(":id", encodeURIComponent(id ?? ""))
      .replace(":entity", entity ?? "")
      .replace(":key", encodeURIComponent(key ?? ""))}?${search}`,
    {
      token: await token(),
    },
  );
  if (r.status === 401) redirect("/login");
  if (r.status === 403 || r.status === 404) notFound();
  if (r.status !== 200) throw new Error(`${path}: ${r.body.error?.message}`);
  return r.body.data;
}
export const api = { get };
