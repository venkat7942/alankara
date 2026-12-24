import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { env } from "@/config/env";
import { loadActor } from "@/services/admin";
import type { Actor } from "@/types/actor";

export async function authClient() {
  const jar = await cookies();
  return createServerClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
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
/** Who is asking, from a verified session. Roles come from our database on every request, never from the token. */
export const currentActor = cache(async (): Promise<Actor | null> => {
  const { data } = await (await authClient()).auth.getClaims();
  const claims = data?.claims;
  return claims?.sub ? loadActor(claims.sub, String(claims.email ?? "")) : null;
});
