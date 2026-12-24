import { z } from "zod";
import { written } from "@/dto/responses";
import type { Actor, Role } from "@/types/actor";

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
