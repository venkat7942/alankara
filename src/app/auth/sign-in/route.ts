import { authClient } from "@/middleware/session";
import { loadActor } from "@/services/admin";
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host"))
    return Response.json({ error: "This request came from another site." }, { status: 403 });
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
  const actor = await loadActor(data.user.id, email);
  if (!actor || (!actor.roles.length && !actor.supplierId)) {
    await client.auth.signOut();
    return Response.json({ error: "This account has no access. Ask an administrator." }, { status: 403 });
  }
  return Response.json({ go: actor.roles.length ? "/admin" : "/supplier" });
}
