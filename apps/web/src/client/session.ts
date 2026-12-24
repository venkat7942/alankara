import "server-only";
import type { Answer } from "@alankara/shared/dto/answers";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { call } from "./api";
import { cookieOptions } from "./cookies";

export async function authClient() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        try {
          all.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          /* pages cannot set cookies; proxy.ts refreshes them */
        }
      },
    },
  });
}
/** The sign-in token from the cookie. It goes to the API and never to the browser's scripts. The API checks it. */
export const token = cache(
  async (): Promise<string | undefined> => (await (await authClient()).auth.getSession()).data.session?.access_token,
);
/** The cookie is sent by browsers without asking, so a change must come from our own pages. */
export function fromElsewhere(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin !== "null"
    ? new URL(origin).host !== request.headers.get("host")
    : origin === "null" || request.headers.get("sec-fetch-site") === "cross-site";
}
export type Me = Answer<"/me">;
/** Who is signed in, asked once for each page. */
export const me = cache(async (): Promise<Me | null> => {
  const signedIn = await token();
  if (!signedIn) return null;
  const r = await call("GET", "/me", { token: signedIn });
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
