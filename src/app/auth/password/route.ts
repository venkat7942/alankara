import { authClient } from "@/middleware/session";
/** Uses the one-time token from the email and sets the password in one step, so opening the link alone spends nothing. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host"))
    return Response.json({ error: "This request came from another site." }, { status: 403 });
  const { token, password } = await request.json().catch(() => ({}));
  if (typeof token !== "string" || typeof password !== "string" || password.length < 10)
    return Response.json({ error: "Use at least 10 characters." }, { status: 422 });
  const client = await authClient();
  const verified = await client.auth.verifyOtp({ token_hash: token, type: "recovery" });
  if (verified.error)
    return Response.json({ error: "This link has expired or was already used. Ask for a new one." }, { status: 401 });
  const { error } = await client.auth.updateUser({ password });
  await client.auth.signOut();
  return error ? Response.json({ error: error.message }, { status: 422 }) : Response.json({ go: "/login?ready=1" });
}
