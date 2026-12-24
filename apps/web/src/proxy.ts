import { createServerClient } from "@supabase/ssr";
import { cookieOptions } from "@/client/cookies";
import { NextResponse, type NextRequest } from "next/server";

/** Keeps the sign-in fresh. It does not decide access: every page and API route checks that itself. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;
  const client = createServerClient(url, key, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (all) => {
        all.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        all.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await client.auth.getClaims();
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg).*)"],
};
