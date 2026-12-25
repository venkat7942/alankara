import { z } from "zod";
import { written } from "@alankara/shared/dto/responses";
import type { Actor, Role } from "@alankara/shared/types/actor";

export type Context<B = unknown> = {
  actor: Actor;
  params: Record<string, string>;
  query: URLSearchParams;
  body: B;
  request: Request;
};
/** staff: any staff role. Lists of roles are extra checks here; services check them again. */
export type Access = "public" | "signed_in" | "staff" | "supplier" | readonly Role[];
export type Route = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  access: Access;
  summary: string;
  schema?: z.ZodType;
  handler: (c: Context<never>) => Promise<unknown>;
  flush?: boolean;
  /** The only fields that may leave the server. */
  response: z.ZodType;
  /** Answers with a file or a redirect in place of JSON. */
  file?: boolean;
};
type Extra = { flush?: boolean; response?: z.ZodType; file?: boolean };

export function route<S extends z.ZodType>(
  method: Route["method"],
  path: string,
  access: Access,
  summary: string,
  schema: S,
  handler: (c: Context<z.output<S>>) => Promise<unknown>,
  extra?: Extra,
): Route;
export function route(
  method: Route["method"],
  path: string,
  access: Access,
  summary: string,
  schema: null,
  handler: (c: Context) => Promise<unknown>,
  extra?: Extra,
): Route;
export function route(
  method: Route["method"],
  path: string,
  access: Access,
  summary: string,
  schema: z.ZodType | null,
  handler: (c: Context<never>) => Promise<unknown>,
  extra: Extra = {},
): Route {
  return { method, path, access, summary, schema: schema ?? undefined, handler, response: written, ...extra };
}
/** Parts of the API that are for people, the scheduler or a provider, never for a key. */
const NO_KEYS = [
  "staff",
  "settings",
  "api-clients",
  "password-resets",
  "integrations",
  "audit-events",
  "config",
  "site",
  "assistant",
  "demo",
  "readiness",
];
/** Letting people in, setting prices, and moving or approving money are a person's decisions. */
const PEOPLE_ONLY = new Set([
  "POST /suppliers/invitations",
  "POST /suppliers/:id/invitations",
  "POST /suppliers/:id/status",
  "PUT /variants/:id/price",
  "POST /requisitions/:id/decision",
  "POST /shipments/:id/costs",
  "DELETE /shipment-costs/:id",
  "POST /shipments/:id/landed-cost",
  "POST /purchase-orders/:id/status",
  "POST /purchase-orders/:id/cancel-remaining",
  "POST /supplier-bills/:id/approve",
  "POST /match-exceptions/:id/resolution",
  "POST /supplier-credits/:id/decision",
  "POST /supplier-payments",
  "POST /quick-purchases",
  "POST /supplier-credits/:id/returned",
  "POST /supplier-disputes/:id/answer",
  "PUT /purchase-orders/:id/payment-terms",
  "POST /orders/:id/cancel",
  "POST /orders/:id/keep",
  "POST /orders/:id/link",
  "POST /orders/:id/refunds",
  "POST /parcels/:id/label",
  "PUT /products/:id/variants",
  "POST /products/:id/approve-and-publish",
  "POST /products/:id/publish-changes",
  "POST /products/:id/unpublish",
  "POST /products/:id/archive",
]);
export const keysMayUse = (r: Route) =>
  r.access !== "public" &&
  r.access !== "supplier" &&
  !NO_KEYS.includes(r.path.split("/")[1]!) &&
  !PEOPLE_ONLY.has(`${r.method} ${r.path}`);
/** What a key needs, such as orders:read. Null when any valid key will do. */
export const scopeOf = (r: Route) =>
  ["/me", "/openapi.json"].includes(r.path) ? null : `${r.path.split("/")[1]}:${r.method === "GET" ? "read" : "write"}`;
export function match(
  routes: Route[],
  method: string,
  segments: string[],
): { route: Route; params: Record<string, string> } | "method" | null {
  let seen = false;
  for (const r of routes) {
    const parts = r.path.split("/").filter(Boolean);
    if (parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    if (!parts.every((p, i) => (p.startsWith(":") ? ((params[p.slice(1)] = segments[i]!), true) : p === segments[i])))
      continue;
    seen = true;
    if (r.method === method) return { route: r, params };
  }
  return seen ? "method" : null;
}
