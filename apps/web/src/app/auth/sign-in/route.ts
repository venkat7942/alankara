import { authClient, fromElsewhere } from "@/client/session";
import { call } from "@/client/api";
export async function POST(request: Request) {
  if (fromElsewhere(request)) return Response.json({ error: "This request came from another site." }, { status: 403 });
  const { email, password } = await request.json().catch(() => ({}));
  if (typeof email !== "string" || typeof password !== "string")
    return Response.json({ error: "Enter your email and password." }, { status: 422 });
  const client = await authClient();
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error)
    return Response.json(
      { error: error.status === 429 ? "Too many tries. Wait a few minutes." : "Email or password is wrong." },
      { status: 401 },
    );
  const { status, body } = await call("GET", "/me", { token: data.session.access_token }).catch(() => ({
    status: 502,
    body: null,
  }));
  if (status !== 200 && status !== 401) {
    await client.auth.signOut();
    return Response.json({ error: "Sign-in is not available right now. Try again in a minute." }, { status: 502 });
  }
  const actor = body.data;
  if (!actor || (!actor.roles.length && !actor.supplierId)) {
    await client.auth.signOut();
    return Response.json({ error: "This account has no access. Ask an administrator." }, { status: 403 });
  }
  return Response.json({ go: actor.roles.length ? "/admin" : "/supplier" });
}
