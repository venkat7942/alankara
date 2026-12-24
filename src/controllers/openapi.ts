import { z } from "zod";
import { keysMayUse, scopeOf, type Route } from "@/middleware/router";

const json = (shape: z.ZodType, io: "input" | "output") => {
  const schema = z.toJSONSchema(shape, { io, unrepresentable: "any" });
  delete schema.$schema;
  return schema as { properties?: Record<string, object> };
};
const problem = (description: string) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/Problem" } } },
});
const query = (name: string, description: string) => ({ name, in: "query", description, schema: { type: "string" } });
function operation(r: Route) {
  const answer = json(r.response, "output"),
    scope = scopeOf(r),
    paged = Boolean(answer.properties?.rows && answer.properties.more);
  return {
    summary: r.summary,
    description: scope ? `Scope: \`${scope}\`.` : "Any valid key.",
    tags: [r.path.split("/")[1]],
    ...(scope ? { "x-scope": scope } : {}),
    parameters: [
      ...[...r.path.matchAll(/:(\w+)/g)].map(([, name]) => ({
        name,
        in: "path",
        required: true,
        schema: { type: "string", format: "uuid" },
      })),
      ...(paged
        ? [
            query("page", "Page number, from 1. A page holds up to 50 rows."),
            query("search", "Text to look for."),
            query("status", "One status, or several separated by commas."),
          ]
        : []),
    ],
    ...(r.schema
      ? { requestBody: { required: true, content: { "application/json": { schema: json(r.schema, "input") } } } }
      : {}),
    responses: {
      [r.method === "POST" ? 201 : 200]: r.file
        ? { description: "A file, or a redirect to one." }
        : {
            description: "Done.",
            content: {
              "application/json": { schema: { type: "object", required: ["data"], properties: { data: answer } } },
            },
          },
      401: problem("The key is missing, wrong, expired or turned off."),
      403: problem("The key lacks the scope or the role."),
      ...(r.path.includes(":") ? { 404: problem("There is no such record, or this key may not see it.") } : {}),
      ...(r.method === "GET" ? {} : { 409: problem("Not allowed in the current state.") }),
      422: problem("Something in the request is wrong. `details` names the fields."),
      429: problem("Too many requests. Wait for the seconds in `Retry-After`."),
    },
  };
}
/** OpenAPI 3.1, made from the route table, with only the routes that a key may use. */
export function openapi(routes: Route[], server: string) {
  const paths: Record<string, Record<string, object>> = {};
  for (const r of routes.filter(keysMayUse))
    (paths[r.path.replace(/:(\w+)/g, "{$1}")] ??= {})[r.method.toLowerCase()] = operation(r);
  return {
    openapi: "3.1.0",
    info: {
      title: "Alankara API",
      version: "1",
      description:
        "Money is a whole number of minor units (`_minor`: cents or paise). Percentages are basis points (`_bp`: 100 is 1%). See docs/CONNECTING.md.",
    },
    servers: [{ url: server }],
    security: [{ key: [] }],
    paths,
    components: {
      securitySchemes: { key: { type: "http", scheme: "bearer", description: "An API client key, ak_..." } },
      schemas: {
        Problem: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: { code: { type: "string" }, message: { type: "string" }, details: {} },
            },
          },
        },
      },
    },
  };
}
