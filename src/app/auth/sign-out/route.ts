import { authClient } from "@/middleware/session";
export async function POST() {
  await (await authClient()).auth.signOut();
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
