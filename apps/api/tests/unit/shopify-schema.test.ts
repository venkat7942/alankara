import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { buildClientSchema, parse, validate } from "graphql";
import { describe, expect, it } from "vitest";
import * as queries from "@/integrations/shopify/queries";

const file = "../../node_modules/@shopify/dev-mcp/dist/data/admin_2026-10.json.gz";
const raw = JSON.parse(gunzipSync(readFileSync(file)).toString());
const schema = buildClientSchema(raw.data ?? raw, { assumeValid: true });
describe("Shopify operations are valid in the published 2026-10 schema", () => {
  for (const [name, query] of Object.entries(queries))
    it(name, () => expect(validate(schema, parse(query)).map((e) => e.message)).toEqual([]));
});
