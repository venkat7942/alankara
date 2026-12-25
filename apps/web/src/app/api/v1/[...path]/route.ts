import { apiUrl } from "@/client/api";
import { fromElsewhere, token } from "@/client/session";
export const runtime = "nodejs";
export const maxDuration = 300;

const problem = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
const KEEP = ["content-type", "content-disposition", "location", "retry-after", "cache-control", "x-request-id"];
/** Passes a request from our pages on to the API, with the person's token added here, where the browser cannot see it. */
async function pass(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  // The scheduler and Shopify talk to the API itself.
  if (["webhooks", "jobs"].includes((await params).path[0]!))
    return problem(404, "not_found", "There is nothing at this address.");
  if (request.method !== "GET" && fromElsewhere(request))
    return problem(403, "origin", "This request came from another site.");
  const { pathname, search } = new URL(request.url),
    signedIn = await token(),
    type = request.headers.get("content-type");
  let answer: Response;
  try {
    answer = await fetch(apiUrl() + pathname + search, {
      method: request.method,
      headers: {
        ...(type ? { "Content-Type": type } : {}),
        // Only counted, to stop someone who asks too often. Vercel writes this header itself, so a visitor cannot choose it.
        "X-Visitor": request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "",
        ...(signedIn ? { Authorization: `Bearer ${signedIn}` } : {}),
      },
      body: request.method === "GET" ? undefined : await request.arrayBuffer(),
      redirect: "manual",
      cache: "no-store",
      // An answer of the assistant can take minutes, and stops when the person leaves or presses Stop.
      signal: pathname.endsWith("/assistant/messages")
        ? AbortSignal.any([request.signal, AbortSignal.timeout(290_000)])
        : AbortSignal.timeout(55_000),
    });
  } catch (error) {
    console.error(JSON.stringify({ path: pathname, error: (error as Error).message }));
    return problem(502, "unreachable", "The server did not answer. Reload the page before you try again.");
  }
  const headers = new Headers();
  for (const name of KEEP) if (answer.headers.has(name)) headers.set(name, answer.headers.get(name)!);
  return new Response(answer.body, { status: answer.status, headers });
}
export { pass as GET, pass as POST, pass as PUT, pass as DELETE };
