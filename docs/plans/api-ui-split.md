# API and UI split: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every read and every change goes through one backend API that our own screens and other companies' systems both use, and the screens become a separate project that is deployed on its own.

**Architecture:** Three parts, each working and shippable alone. Part 1 adds the missing read endpoints and moves every page onto them, still in one app. Part 2 adds API keys and a Swagger file for other companies. Part 3 moves the code into `apps/api` and `apps/web`, two Vercel projects in one GitHub repository.

**Tech stack:** Next.js 16 for both apps (the API app has routes only), TypeScript, zod 4, Postgres through `postgres`, Supabase Auth and Storage, Vitest, Playwright, npm workspaces. One new package: `swagger-ui-dist`.

**Spec:** the owner's message of 24 December 2026, written out under "What was asked", and `docs/ARCHITECTURE.md`.

## What was asked

1. No edge functions. Business logic stays in the app layer.
2. The database only stores data.
3. UI and backend are separate and deployed separately.
4. Another company can connect to the API with its own client and show our data inside its own tool, without our UI. ServiceNow is the first one in mind.
5. Both directions: they call us, and we can call them.
6. The API is described with Swagger.

## Decisions

| Question                            | Decision                                                                                                      | Reason                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Rules in the database               | Keep the stock, status and access rules there as a second lock. No new business logic goes in.                | They stop overselling and one supplier seeing another's rows, even when the code has a mistake.  |
| One repository or two               | One GitHub repository, two apps, two Vercel projects.                                                         | A change to the API and its screen can be tested together, and each app still deploys by itself. |
| API framework                       | Stay on Next.js, with routes only.                                                                            | The router, validation and error handling already work there.                                    |
| How a browser reaches the API       | Browser → UI server → API. The UI server swaps the session cookie for a bearer token.                         | The token never reaches page scripts, and the API needs no cookies and no cross-site rules.      |
| How another company reaches the API | `Authorization: Bearer ak_...`, straight to the API.                                                          | Every tool can send this header.                                                                 |
| What a key may do                   | A key belongs to a hidden user with ordinary staff roles, and scopes narrow it further. It is never an admin. | The access rules in the database then apply to keys with no change.                              |
| Staff and supplier reads            | Separate paths: `/purchase-orders` and `/supplier/purchase-orders`.                                           | Each route has one fixed list of fields, so nothing internal can slip into a supplier's answer.  |
| Shape of a list                     | `{ "data": { "rows": [...], "more": true } }`, 50 rows, with `page`, `search` and `status`.                   | This is what the pages already use.                                                              |

## Not in this plan

- **Selling Alankara as a module for another company's own business.** Today the database holds one business. A second company running its own orders in it needs each row to belong to a company. That is a project of its own. This plan lets other companies work with **Alankara's** data.
- **Calling ServiceNow or another named system.** We already call Shopify, Books, Shippo and email through adapters in `src/integrations` and the outbox. A new system gets an adapter the same way, once its API and the wanted actions are known.
- New screens or a new look, apart from one page for API clients.

## Global constraints

- `/api/v1` keeps working throughout. Within version 1, fields and routes may be added but not removed or renamed.
- No Supabase Edge Functions, and no `runtime = "edge"`.
- SQL lives only in `src/repositories`. Applied migrations are never edited.
- "Show a supplier another supplier's data, or any margin, selling price or customer detail": never.
- "Print, log, commit or ask in chat for a secret": never. A key is shown once, on screen, to the admin who made it.
- The owner says yes first to: the migration in Task 5, creating or changing a Vercel project, and any deployment.
- "Leave Preview without database settings." This holds for both projects.
- Tests use a local Postgres only.
- Before every commit: `npm run format:check && npm run lint && npm run typecheck && npm test`, and `npm run test:e2e` when a screen or an integration changed.

## Review focus

1. **Hidden fields.** A page reads a whole row and shows part of it. Sent as JSON, all of it would be visible. Expected: an answer holds only the listed fields. Task 1.
2. **A disabled or expired key** used from a connection that is already open. Expected: refused on the next request. Task 6.
3. **The API is down or slow while the UI is up.** Expected: the page says so and offers a retry, and a form keeps what was typed. Task 9.
4. **A session that expires in the middle of a form.** Expected: the UI server renews it, or the form says to sign in and keeps the text. Task 9.
5. **A list that changes between pages.** Expected: rows with the same date keep a fixed order, so none is skipped. Task 2.

---

# Part 1: every read goes through the API

One app still. Nothing changes for the people who use it.

### Task 1: Every route states what it returns

**Files:**

- Create: `src/dto/responses.ts`, `tests/unit/routes.test.ts`
- Modify: `src/middleware/router.ts`, `src/middleware/handler.ts`, every file in `src/controllers`

**Interfaces:**

- Produces: `Route.response: z.ZodType | "file"`; `list(row: z.ZodType)`, `stamp` and `written` from `src/dto/responses.ts`.

- [ ] **Step 1: Write the failing tests** in `tests/unit/routes.test.ts`

```ts
it("every route says what it returns", () => {
  expect(routes.filter((r) => !r.response).map((r) => `${r.method} ${r.path}`)).toEqual([]);
});
it("fields that are not listed never leave the server", () => {
  const shape = z.object({ id: z.string(), at: stamp });
  expect(shapeAnswer(shape, { id: "1", at: new Date(0), secret: "x" })).toEqual({
    id: "1",
    at: "1970-01-01T00:00:00.000Z",
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/unit/routes.test.ts`. Expected: FAIL, `shapeAnswer` is not exported.
- [ ] **Step 3:** Export `shapeAnswer(shape: z.ZodType, value: unknown): unknown` from `src/dto/responses.ts`. It turns the value into plain JSON first, so dates are text, then parses it with the shape. `stamp` is `z.iso.datetime()`. `list(row)` is `z.object({ rows: z.array(row), more: z.boolean() })`. `written` is an object with optional `id`, `number`, `status` and `ok`.
- [ ] **Step 4:** Make `response` a required argument of `route()`, and let `handler.ts` pass each result that is not a `Response` through `shapeAnswer`. PDF, CSV and redirect routes use `"file"`.
- [ ] **Step 5:** Give all 90 routes a response. Use `written`, plus only the extra fields that `ActionForm`, `Label`, `Upload` and `PriceCalculator` read.
- [ ] **Step 6:** Run every check, including `npm run test:e2e`. Expected: all pass.
- [ ] **Step 7:** Commit: `Every API route states what it returns`.

### Task 2: Read endpoints for staff

**Files:**

- Create: `src/services/reads.ts`, `src/dto/staff.ts`, `src/controllers/reads.ts`, `tests/integration/reads.test.ts`
- Modify: `src/controllers/index.ts`, `src/repositories/views.ts`

**Interfaces:**

- Consumes: `list`, `stamp`, `Route.response` from Task 1.
- Produces: the routes below. Each detail route returns the record with its children in one object, which is what its page loads today.

| Route                                                                                                | Returns                                                                                         |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET /me` (anyone signed in)                                                                         | name, email, roles, supplier ID                                                                 |
| `GET /config`                                                                                        | time zone, business settings, currencies, warehouses, bins, which outside systems are connected |
| `GET /dashboard`, `/reports/products`, `/reports/aging`, `/reports/suppliers`                        | the home page and report figures                                                                |
| `GET /suppliers`, `/suppliers/:id`                                                                   | detail adds documents, history, notes, prices, orders, balance                                  |
| `GET /proposals`, `/proposals/:id`                                                                   | detail adds documents, messages, history, comparable offers                                     |
| `GET /sourcing-requests`, `/sourcing-requests/:id`, `/requisitions`, `/requisitions/:id`             | detail of a request adds quotes                                                                 |
| `GET /purchase-orders`, `/purchase-orders/:id`                                                       | detail adds lines, progress, history, bills, payments, shipments                                |
| `GET /shipments`, `/shipments/:id`, `/shippable-lines`                                               | detail adds lines, costs, compliance, receipts, landed cost, documents, history                 |
| `GET /supplier-bills`, `/supplier-bills/:id`, `/supplier-payments`, `/supplier-returns`              | detail adds lines, differences, credits, payments, documents, history                           |
| `GET /products`, `/products/:id`, `/variants`, `/supplier-prices`, `/product-categories`, `/pricing` | detail adds variants, stock, lots, movements, prices, photos                                    |
| `GET /inventory/stock`, `/inventory/movements`                                                       | lists                                                                                           |
| `GET /orders`, `/orders/:id`, `/customers`, `/returns`, `/refunds`                                   | detail adds lines, parcels, returns, refunds, profit, history                                   |
| `GET /integrations/shopify`, `/integrations/books`                                                   | connection, queue, messages, runs, events, payouts                                              |
| `GET /audit-events`, `/staff`                                                                        | admin and auditor only                                                                          |

- [ ] **Step 1: Write the failing tests** in `tests/integration/reads.test.ts`. They send real requests through `handle()` with a stubbed session.
  - `every staff read answers 200 and matches its own shape`: loops over all GET routes that have a shape, against the data of the scenario test.
  - `a role sees only what the database allows`: a `warehouse` user gets 404 for `/supplier-bills/:id`, and `/purchase-orders/:id` has `payments: []`.
  - `profit is only for sales, finance, admin and auditor`: `/orders/:id` has `profit: null` for `fulfillment`.
  - `pages do not skip rows with the same date`: 120 suppliers with one `created_at` give 120 different IDs over three pages.
- [ ] **Step 2:** Run `npx vitest run tests/integration/reads.test.ts`. Expected: FAIL with 404 answers.
- [ ] **Step 3:** Add one function per route in `src/services/reads.ts`, named after the resource: `reads.orders(actor, page: Page)` and `reads.order(actor, id: string)`. Each moves the `read(actor, ...)` block out of its page unchanged. A missing record throws `notFound`. Photos and documents get signed links here.
- [ ] **Step 4:** Add the row ID as the last `order by` column of every paged query in `views.ts`.
- [ ] **Step 5:** Run every check. Expected: all pass. Commit: `Add read endpoints for staff`.

### Task 3: Read endpoints for suppliers, and the invitation check

**Files:**

- Create: `src/dto/supplier.ts`
- Modify: `src/services/reads.ts`, `src/controllers/reads.ts`, `src/controllers/index.ts`
- Test: `tests/integration/access.test.ts`

**Interfaces:**

- Produces: `GET /supplier/home`, `/supplier/profile`, `/supplier/payments`, and a list and `/:id` for `/supplier/products`, `/supplier/requests`, `/supplier/purchase-orders`, `/supplier/shipments` and `/supplier/bills`. Also `POST /suppliers/invitations/check` with `{ token }`, open to anyone, so the token never appears in an API address or a log.

- [ ] **Step 1: Write the failing tests** in `tests/integration/access.test.ts`
  - `a supplier cannot open another supplier's record through any route`: every `/supplier/*/:id` answers 404 for the other supplier.
  - `supplier answers hold no internal fields`: walks every supplier answer and expects none of these keys at any depth: `fx_rate`, `fx_date`, `created_by`, `approved_by`, `price_minor`, `margin`, `landed`, `customer`, `compliance`.
  - `a supplier gets 403 on every staff read`.
- [ ] **Step 2:** Run `npx vitest run tests/integration/access.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Add the functions and shapes. List each field by hand, from what the supplier pages show today. Do not build a supplier shape from a staff shape.
- [ ] **Step 4:** Run every check. Expected: all pass. Commit: `Add read endpoints for suppliers`.

### Task 4: Move all pages onto the API

**Files:**

- Create: `src/client/api.ts`
- Modify: the 43 files in `src/app` that import `@/repositories`; `src/components/ui.tsx`, `options.ts` and `supplierFields.ts`; `eslint.config.mjs`

**Interfaces:**

- Produces: `api.get<R extends ReadPath>(path: R, options?: { params?: Record<string, string>; query?: Record<string, string | undefined> }): Promise<Answer<R>>`. `ReadPath` and `Answer` are types taken from the route table. A 404 calls `notFound()` of Next.js and a 401 redirects to `/login`.

- [ ] **Step 1:** Add the lint rule that fails: files in `src/app` and `src/components` may not import `@/repositories/*`, `@/services/*`, `@/integrations/*` or `@/config/env`. The exceptions are `src/app/api` and `src/app/auth`.
- [ ] **Step 2:** Run `npm run lint`. Expected: FAIL in 43 or more files.
- [ ] **Step 3:** Write `api.get`. In this part it calls `handle()` inside the same process, so there is no network hop and Deployment Protection is not in the way.
- [ ] **Step 4:** Move the pages: suppliers and proposals, then purchasing, shipments and bills, then products and inventory, then orders, then settings, reports and integrations, then the supplier portal. Run `npm run test:e2e` and commit after each group. Dates now arrive as text, so the date helpers in `ui.tsx` take a string.
- [ ] **Step 5:** Run every check. Expected: lint passes with the new rule, and the 37 browser checks pass without editing them. Commit: `Screens read through the API only`.

---

# Part 2: other companies can connect

### Task 5: API clients and their keys

**Files:**

- Create: `supabase/migrations/20261224000500_api_clients.sql`, `src/repositories/clients.ts`, `src/services/clients.ts`, `src/controllers/clients.ts`, `tests/integration/clients.test.ts`
- Modify: `src/integrations/supabase-admin.ts`, `src/services/admin.ts`, `src/types/database.ts`, `docs/DATABASE.md`

**Interfaces:**

- Produces: `createClient(actor, { name, roles, scopes, requests_per_minute, expires_at }): Promise<{ id: string; key: string }>`, `replaceKey(actor, id): Promise<{ key: string }>`, `disableClient(actor, id): Promise<{ ok: true }>`, `clientByKey(key: string): Promise<{ actor: Actor; scopes: string[]; clientId: string; perMinute: number } | null>`. Routes under `/api-clients`, admin only.

Tables, both with row level security and no browser access:

- `api_clients`: `id`, `user_id` (unique, to `profiles`), `name`, `scopes text[]`, `key_hash` (unique), `key_prefix`, `requests_per_minute int default 60 check (between 1 and 1000)`, `expires_at`, `last_used_at`, `revoked_at`, `created_by`, `created_at`. Admins may read all columns except `key_hash`.
- `api_usage`: `client_id`, `minute`, `requests`; primary key `(client_id, minute)`. The daily job deletes rows older than 7 days.

- [ ] **Step 1: Write the failing tests** in `tests/integration/clients.test.ts`
  - `a key is shown once and only its hash is stored`: the key matches `/^ak_[A-Za-z0-9_-]{43}$/`, and no column of `api_clients` or `audit_events` contains it.
  - `a client can never be an admin`: roles `["admin"]` is refused.
  - `the hidden user cannot sign in or reset a password`.
  - `replacing a key stops the old one`.
- [ ] **Step 2:** Run the file. Expected: FAIL, the table does not exist.
- [ ] **Step 3:** Write the migration and the service. The key is 32 random bytes, stored as a SHA-256 hash like the invitation tokens. The hidden user is made through Supabase Auth with the address `client-<id>@api.invalid`, no password, and banned from signing in. `/staff` leaves it out.
- [ ] **Step 4:** Run every check on the local database. Expected: all pass. Commit: `Add API clients`.
- [ ] **Step 5:** Ask the owner before applying the migration to Supabase.

### Task 6: Accept keys, limit them, record who did what

**Files:**

- Modify: `src/middleware/handler.ts`, `session.ts`, `router.ts`, `src/types/actor.ts`
- Test: `tests/integration/clients.test.ts`

**Interfaces:**

- Consumes: `clientByKey` from Task 5.
- Produces: `scopeOf(route: Route): string`, which is the first part of the path and `read` or `write`, such as `orders:read`. `Route.keys?: false` marks a route that keys can never use.

Keys can never use: `staff`, `settings`, `api-clients`, `password-resets`, `integrations`, `audit-events`, `jobs`, `webhooks`, `supplier/*`, and the routes that move or approve money: refunds, label purchase, supplier payments, bill approval, credit decisions and order cancellation. A person does those.

- [ ] **Step 1: Write the failing tests**
  - `a key with orders:read lists orders`, and gets 403 with code `scope` on `POST /orders/:id/status`.
  - `roles still apply under the scopes`: a `warehouse` client with `supplier-bills:read` gets no bills.
  - `money routes refuse every key`: loops over the routes marked `keys: false` and expects 403.
  - `an expired or disabled key gets 401 on the next request`.
  - `request 61 in one minute gets 429 with Retry-After`, also when all 61 are sent at once.
  - `a change made with a key names the client in the audit history`.
  - `a wrong bearer token never falls back to the cookie`.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3:** In `handle()`, an `Authorization: Bearer ak_...` header decides who is asking, and the cookie is ignored. Count the request with one `insert ... on conflict do update ... returning`. Skip the same-site check for keys, because no browser sends them by itself.
- [ ] **Step 4:** Run every check. Expected: all pass. Commit: `Accept API keys with scopes and limits`.

### Task 7: Swagger file and the page for API clients

**Files:**

- Create: `scripts/generate-openapi.ts`, `docs/openapi.json`, `src/app/admin/api-clients/page.tsx`, `src/app/admin/api-docs/page.tsx`, `docs/CONNECTING.md`
- Modify: `package.json`, `.github/workflows/ci.yml`, `src/components/Shell.tsx`
- Test: `tests/unit/openapi.test.ts`, `tests/e2e/run.ts`

**Interfaces:**

- Consumes: `Route.schema`, `Route.response`, `scopeOf`.
- Produces: `openapi(routes: Route[]): object`, OpenAPI 3.1; `GET /openapi.json` for signed-in staff and any valid key, with only the routes that keys may use.

- [ ] **Step 1: Write the failing tests**
  - `every route a key may use is in the file with its scope, body and answer`.
  - `routes that keys cannot use are not in the file`.
  - In the browser test: make a client, see its key once, reload and see only its prefix, call `GET /orders` with the key, disable the client, and get 401.
- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3:** Build the file with `z.toJSONSchema`, as `scripts/generate-api-docs.ts` does. Show it with `swagger-ui-dist`, served from our own site.
- [ ] **Step 4:** In CI, run `npm run docs:api && git diff --exit-code docs`, so a change to the API is always visible in review.
- [ ] **Step 5:** Write `docs/CONNECTING.md`: getting a key, paging, limits, errors, `idempotency_key`, and a worked ServiceNow REST Message that lists orders.
- [ ] **Step 6:** Run every check. Expected: all pass. Commit: `Add the Swagger file and the API client page`.

---

# Part 3: two projects

### Task 8: Two apps in one repository

**Files:** moves only, no change in behavior.

- `apps/api`: `controllers`, `services`, `repositories`, `integrations`, `middleware`, `validators`, `config`, `app/api`, `assets`, `scripts`, `tests/unit`, `tests/integration`
- `apps/web`: `app` without `app/api`, `components`, `client`, `proxy.ts`
- `packages/shared`: `dto`, `types/actor.ts`, `utilities/money.ts`, date helpers, and the types of the route table
- `supabase`, `docs` and `tests/e2e` stay at the top

- [ ] **Step 1:** Add a test that `apps/web/package.json` has no `postgres` and that no file in `apps/web` imports from `apps/api`. Expected: FAIL.
- [ ] **Step 2:** Move the files with `git mv`, set up npm workspaces, and keep the root commands `dev`, `build`, `lint`, `typecheck`, `test` and `test:e2e`, so CI and the habits in `CLAUDE.md` stay the same.
- [ ] **Step 3:** Run every check. Expected: all pass. Commit: `Move the API and the screens into separate apps`.

### Task 9: The UI server talks to the API over the network

**Files:**

- Create: `apps/web/src/app/api/v1/[...path]/route.ts`, `apps/web/src/config/env.ts`
- Modify: `apps/web/src/client/api.ts`, `apps/web/src/app/auth/*`, `apps/api/src/middleware/session.ts`, `apps/api/src/config/env.ts`, `apps/api/src/services/shopify.ts`, `tests/e2e/run.ts`

**Interfaces:**

- Consumes: `api.get` from Task 4. Its callers do not change.
- Produces: `API_URL` (web: where the API is; api: its own public address, used for Shopify messages). `APP_URL` stays the address of the screens, used for links in emails.

- [ ] **Step 1: Write the failing browser checks**, with the API on its own port
  - `the page scripts never see a token`: no request from the browser goes to the API's address, and no answer contains the access token.
  - `the UI refuses to pass on webhooks and jobs`: 404 on both.
  - `when the API is down the page says so and a form keeps its text`.
  - `a session that ran out is renewed in the middle of a form`.
  - `a change from another site is refused`: 403 with a foreign `Origin`.
  - `PDF, CSV and document links still open`.
- [ ] **Step 2:** Run `npm run test:e2e`. Expected: FAIL.
- [ ] **Step 3:** The web route checks `Origin`, takes the access token from the cookie session, and passes on method, query, body, status, `Content-Type`, `Content-Disposition` and `Location`, without following redirects. It waits at most 60 seconds and answers 502 in our usual error shape when the API cannot be reached.
- [ ] **Step 4:** The API accepts only bearer tokens: a Supabase token checked with `getClaims(token)`, or an `ak_` key. It no longer reads cookies. Roles still come from the database on every request.
- [ ] **Step 5:** Sign-in in the web app uses `GET /me` in place of `loadActor`. The register page uses `POST /suppliers/invitations/check`.
- [ ] **Step 6:** Run every check. Expected: all pass. Commit: `The screens call the API over the network`.

### Task 10: Deploy each one by itself

**Files:**

- Create: `apps/api/vercel.json` with the daily schedule, `apps/web/vercel.json`
- Modify: `.github/workflows/ci.yml`, `README.md`, `.env.example`, `docs/ARCHITECTURE.md`, `docs/STATUS.md`, `docs/DEFINITION_OF_DONE.md`, `CLAUDE.md`

|              | UI: the existing project `alankara`                  | API: a new project `alankara-api`                                                                                         |
| ------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Settings     | `API_URL`, `APP_URL`, the two public Supabase values | `API_URL`, `APP_URL`, `DATABASE_URL`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, and the Shopify, Books, Shippo and email keys |
| Deploys when | `apps/web` or `packages/shared` changes              | `apps/api`, `packages/shared` or `supabase` changes                                                                       |

- [ ] **Step 1:** Ask the owner before creating `alankara-api` and before setting the root folder of each project.
- [ ] **Step 2:** Split the deploy job in two. When both changed, the API goes first and the UI waits for its live check. Each keeps the `DEPLOY_ENABLED` switch.
- [ ] **Step 3:** Live checks. API: health 200, `/orders` without a key 401, scheduler 401, forged Shopify message 401. UI: sign-in page 200, `/api/v1/jobs/daily` 404.
- [ ] **Step 4:** Update the documents, with one rule in `CLAUDE.md`: a removed or renamed field needs `/api/v2`.
- [ ] **Step 5:** Run every check. Commit: `Deploy the API and the screens separately`. Deploy only after the owner says yes.
