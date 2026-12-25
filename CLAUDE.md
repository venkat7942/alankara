# Alankara: rules for Claude Code

Indian suppliers, purchase orders, US warehouse, landed cost, Shopify sales, hand-off to Druthion Books. Two Next.js apps on Supabase and Vercel: `apps/api` (the API) and `apps/web` (the screens), with `packages/shared` between them.

Read first: `docs/STATUS.md` (what is proven and what is not), `docs/ARCHITECTURE.md`, `docs/WORKFLOWS.md`. The remaining work is in `docs/CLAUDE_CODE_PROMPT.md`; finished means `docs/DEFINITION_OF_DONE.md` passes.

## Never

- Change UnderCover, Druthion One, or the `Druthion-Website-V1` repository.
- Make a bank payment. The app only records payments made elsewhere.
- Print, log, commit or ask in chat for a secret. Secrets go in `apps/api/.env.local`, Vercel or GitHub settings, typed by the owner.
- Fake a provider's success, or say delivered without the provider's confirmation.
- Show a supplier another supplier's data, or any margin, selling price or customer detail.
- Say "production-ready" before the real provider checks have passed.
- Run the tests or `seed:dev` against the hosted database. `TEST_DATABASE_URL` is always a local Postgres.
- Point local work at the hosted database. `npm run dev` has its own; `npm run dev:hosted` is the owner's to run.

## Ask the owner first

Applying a migration, deleting data, changing account settings, buying a label or a plan, sending an email to a real person, going live on a real Shopify store.

## How the code is arranged

`/api/v1` route, then controllers, services, repositories, database. SQL lives only in `apps/api/src/repositories`. Writes check the role and the owner in the service. Stock changes only through `inventory_movements`. Calls to outside systems go through the outbox, never inside a transaction. Applied migrations are never edited; add a new file.

`apps/web` holds no secret, no database client and no business rule. It reads and changes everything through the API. Other companies use the same API with a key (`docs/CONNECTING.md`), so adding a field is fine, but removing or renaming one needs `/api/v2`. After changing a route run `npm run docs:api`.

## Screens

`docs/DESIGN.md` is the source of truth for every screen. The `ui-ux-pro-max` skill is only for UX and accessibility checks: ignore its colors, fonts and styles, and never run it with `--design-system` or `--persist`, even though the skill calls that step required.

## Before every commit

`npm run format:check && npm run lint && npm run typecheck && npm test`, and `npm run test:e2e` when a screen or an integration changed.
