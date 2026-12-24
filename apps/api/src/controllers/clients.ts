import { z } from "zod";
import { env } from "@/config/env";
import { answers } from "@alankara/shared/dto/answers";
import { keysMayUse, route, scopeOf } from "@/middleware/router";
import * as clients from "@/services/clients";
import { ROLES } from "@alankara/shared/types/actor";
import { routes } from ".";
import { openapi } from "./openapi";

const scopes = () => [...new Set(routes.filter(keysMayUse).flatMap((r) => scopeOf(r) ?? []))].sort();
const shown = { response: z.object({ id: z.string(), key: z.string() }) };
const list = [
  route(
    "GET",
    "/api-clients",
    ["auditor"],
    "List the systems that may connect, and every scope there is.",
    null,
    async (c) => ({ clients: await clients.list(c.actor), scopes: scopes() }),
    { response: answers["/api-clients"] },
  ),
  route(
    "POST",
    "/api-clients",
    [],
    "Let another system connect. The key is shown once.",
    z.object({
      name: z.string().trim().min(1).max(80),
      roles: z.array(z.enum(ROLES)).min(1, "Choose at least one role."),
      scopes: z
        .array(z.string())
        .min(1, "Choose at least one scope.")
        .refine((all) => all.every((s) => scopes().includes(s)), "There is no such scope."),
      requests_per_minute: z.number().int().min(1).max(1000).default(60),
      expires_on: z.iso.date().nullable().default(null),
    }),
    (c) => clients.create(c.actor, c.body),
    shown,
  ),
  route(
    "POST",
    "/api-clients/:id/key",
    [],
    "Replace a key. The old one stops at once.",
    null,
    (c) => clients.replaceKey(c.actor, c.params.id!),
    shown,
  ),
  route("DELETE", "/api-clients/:id", [], "Turn a client off for good.", null, (c) =>
    clients.disable(c.actor, c.params.id!),
  ),
  route(
    "GET",
    "/openapi.json",
    "staff",
    "This description, as an OpenAPI file.",
    null,
    async () => Response.json(openapi(routes, `${env().API_URL}/api/v1`)),
    { file: true },
  ),
];
export default list;
