import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Answer, ReadPath } from "@alankara/shared/dto/answers";
import { call } from "./api";

type SitePath = Extract<ReadPath, `/site/${string}`>;
/** Reads for the website. They never carry a sign-in, so a page looks the same for the owner and for a customer. */
export async function site<P extends SitePath>(path: P, part = "", query = ""): Promise<Answer<P>> {
  const r = await call("GET", `${path.replace(/:\w+/, encodeURIComponent(part))}${query && `?${query}`}`);
  if (r.status === 404 || r.status === 422) notFound();
  if (r.status !== 200) throw new Error(`${path}: ${r.body.error?.message}`);
  return r.body.data;
}
export const shop = cache(() => site("/site/shop"));
/** The address customers use, for search engines and shared links. */
export async function origin() {
  const known = process.env.SITE_URL?.trim() || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (known) return known.startsWith("http") ? known.replace(/\/+$/, "") : `https://${known}`;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}
