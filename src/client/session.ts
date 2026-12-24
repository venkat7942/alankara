import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Answer } from "@/dto/answers";
import { call } from "./api";

export type Me = Answer<"/me">;
/** Who is signed in, asked once for each page. */
export const me = cache(async (): Promise<Me | null> => {
  const r = await call("GET", "/me");
  if (r.status === 401) return null;
  if (r.status !== 200) throw new Error(`/me: ${r.body.error?.message}`);
  return r.body.data;
});
export async function staffPage(): Promise<Me> {
  const actor = await me();
  if (!actor) redirect("/login");
  if (!actor.roles.length) redirect(actor.supplierId ? "/supplier" : "/login?denied=1");
  return actor;
}
export async function supplierPage(): Promise<Me & { supplierId: string }> {
  const actor = await me();
  if (!actor) redirect("/login");
  if (!actor.supplierId) redirect(actor.roles.length ? "/admin" : "/login?denied=1");
  return actor as Me & { supplierId: string };
}
