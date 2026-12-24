import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { env } from "@/config/env";
import { routes } from "@/controllers";
import { shapeAnswer } from "@/dto/responses";
import { ProviderError } from "@/integrations/types";
import * as clients from "@/services/clients";
import { flush } from "@/services/jobs";
import { SYSTEM, type Actor } from "@/types/actor";
import { AppError, forbidden, invalid, translate } from "@/utilities/errors";
import { keysMayUse, match, scopeOf, type Access, type Route } from "./router";
import { currentActor } from "./session";

const reply = (status: number, body: unknown, id: string, more: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Request-Id": id, ...more } });

function allow(access: Access, actor: Actor | null): Actor {
  if (access === "public") return actor ?? { ...SYSTEM, system: false, label: "visitor" };
  if (!actor) throw new AppError(401, "signed_out", "Sign in first.");
  if (
    access === "supplier"
      ? !actor.supplierId
      : access === "staff"
        ? !actor.roles.length
        : access === "signed_in"
          ? false
          : !actor.roles.includes("admin") && !access.some((r) => actor.roles.includes(r))
  )
    throw forbidden();
  return actor;
}
/** Undefined only when there is no Authorization header at all. */
const bearer = (request: Request) =>
  request.headers
    .get("authorization")
    ?.replace(/^Bearer\b/i, "")
    .trim();
/** Another company's system. Its scopes are checked first, then its roles like anyone's. */
async function byKey(key: string, route: Route): Promise<Actor> {
  const client = await clients.clientByKey(key);
  if (!client) throw new AppError(401, "key", "This key is not valid. It may have expired or been replaced.");
  await clients.countRequest(client);
  const scope = scopeOf(route);
  if (!keysMayUse(route)) throw new AppError(403, "people_only", "A person must do this. Keys cannot.");
  if (scope && !client.scopes.includes(scope)) throw new AppError(403, "scope", `This key needs the scope ${scope}.`);
  return client.actor;
}
/** Browsers send cookies by themselves, so changes must come from our own pages. */
function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== env().APP_URL && origin !== new URL(request.url).origin)
    throw new AppError(403, "origin", "This request came from another site.");
}
/** `who` finds the person who asks. It runs only when the route needs it. */
export async function handle(
  request: Request,
  segments: string[],
  who: () => Promise<Actor | null> = currentActor,
): Promise<Response> {
  const id = randomUUID();
  try {
    const found = match(routes, request.method, segments);
    if (!found) throw new AppError(404, "not_found", "There is nothing at this address.");
    if (found === "method") throw new AppError(405, "method", "That method is not supported here.");
    const { route, params } = found;
    for (const [k, v] of Object.entries(params))
      if (k.endsWith("id") && !z.uuid().safeParse(v).success)
        throw new AppError(404, "not_found", "That record was not found.");
    const machine = segments[0] === "webhooks" || segments[0] === "jobs";
    // A key decides alone who asks: a wrong one never falls back to the cookie.
    const key = route.access === "public" ? undefined : bearer(request);
    if (request.method !== "GET" && !machine && key === undefined) sameOrigin(request);
    const caller = key !== undefined ? await byKey(key, route) : machine ? null : await who();
    const actor = allow(route.access, caller);
    let body: unknown = undefined;
    if (route.schema) {
      if (Number(request.headers.get("content-length") ?? 0) > 1_000_000)
        throw new AppError(413, "too_large", "That is too much data for one request.");
      if (!request.headers.get("content-type")?.includes("application/json"))
        throw new AppError(415, "type", "Send JSON.");
      const json = await request.json().catch(() => {
        throw invalid("The request is not valid JSON.");
      });
      const parsed = route.schema.safeParse(json);
      if (!parsed.success) {
        const issue = parsed.error.issues[0]!;
        throw invalid(
          /^(Invalid|Too|Expected)/.test(issue.message)
            ? `Check ${
                issue.path
                  .filter((p) => typeof p === "string")
                  .join(" ")
                  .replaceAll("_", " ") || "the form"
              }.`
            : issue.message,
          parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        );
      }
      body = parsed.data;
    }
    const result = await route.handler({
      actor,
      params,
      query: new URL(request.url).searchParams,
      body,
      request,
    } as never);
    if (route.flush)
      after(() =>
        flush().catch((e) => console.error(JSON.stringify({ request: id, job: "flush", error: (e as Error).message }))),
      );
    if (result instanceof Response) return result;
    return reply(request.method === "POST" ? 201 : 200, { data: shapeAnswer(route.response, result) }, id);
  } catch (error) {
    const known =
      translate(error) ?? (error instanceof ProviderError ? new AppError(502, "provider", error.message) : null);
    if (known)
      return reply(
        known.status,
        { error: { code: known.code, message: known.message, details: known.details } },
        id,
        known.status === 429 ? { "Retry-After": String(60 - new Date().getUTCSeconds()) } : {},
      );
    // The log gets the reason, never the request body.
    console.error(
      JSON.stringify({
        request: id,
        method: request.method,
        path: segments.join("/"),
        error: (error as Error).message,
        stack: (error as Error).stack?.split("\n").slice(1, 5),
      }),
    );
    return reply(
      500,
      {
        error: {
          code: "internal",
          message: "Something went wrong on our side. Reload the page before you try again.",
          request_id: id,
        },
      },
      id,
    );
  }
}
