# Architecture

Two Next.js apps that are deployed separately, one Postgres database, one repository.

```
Browser (admin, supplier portal)
        |  session cookie
        v
  apps/web: screens, sign-in         Other systems      Shopify            Scheduler
        |  bearer token                 | ak_ key         | signed webhook   | secret key
        v                               v                 v                  v
  apps/api: src/app/api/v1/[...path]  ->  middleware (access, scopes, limits, validation, errors)
        v
  controllers  ->  services  ->  repositories  ->  Postgres (Supabase)
                      |
                      +-> integrations: shopify, books, shipping, email, ai, supabase (sign-in, files)
```

| Folder                      | Job                                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/controllers`  | The route table: path, who may call it, input rules, which service runs. `API_CONTRACTS.md` and `openapi.json` come from it. |
| `apps/api/src/services`     | Business rules and transactions. No SQL (a lint rule checks this).                                                           |
| `apps/api/src/repositories` | All SQL.                                                                                                                     |
| `apps/api/src/integrations` | One adapter per outside system behind the interfaces in `types.ts`.                                                          |
| `apps/api/src/validators`   | Input and settings rules.                                                                                                    |
| `packages/shared/src/dto`   | The shape of every answer. The API checks its answers against it, and the screens take their types from it.                  |
| `apps/web/src/client`       | How a screen calls the API, and the page guards.                                                                             |
| `apps/web/src/app`          | Screens. `app/api` passes the browser's requests on to the API, with the person's token added on the server.                 |

## Who is asking

- **People** sign in on the screens. The token stays in a cookie that page scripts cannot read. `apps/web` sends it to the API, which verifies it and loads the person's roles from the database on every request.
- **Other systems** send a key. A key has scopes, staff roles and a limit for each minute, and can never move money or change people and settings. See `CONNECTING.md`.
- The API ignores cookies, so another website cannot act as a signed-in person. `apps/web` refuses changes that come from another site.

One route file serves every path, so each request passes the same access, origin, size and validation checks.

## Two ways to the database

- **Reads** run with `set local role authenticated` and the person's ID, so row level security decides what they see. A mistake in a page cannot show one supplier another supplier's rows.
- **Changes** run on the service connection after the service checks role and ownership. Browsers have no write rights on any table.

## Rules that hold under load

- Stock changes only by adding to `inventory_movements`. A trigger updates the balances. `CHECK` rules refuse negative stock and reserving more than exists.
- Every movement, receipt, payment, event and webhook has a unique key. The same key twice does nothing.
- Rows are locked before they are judged, in a fixed order.
- Status changes must be listed in `app.state_transitions`. A trigger refuses others and writes the history.

## Outside systems

Nothing calls a provider inside a database transaction. Changes to send are written to `outbox` or `financial_events` in the same transaction as the business change, then sent right after the reply and again by the scheduler. Failures wait 1 minute, then longer each time, up to 6 hours. After 10 tries, or a refusal that will not pass by itself, the item stops and shows in the admin for a person.
