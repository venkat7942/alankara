# Status

## Implemented and tested locally

All ten phases in `REQUIREMENTS.md`, except the items under "Not built". Tested on Postgres 17 with the real migrations: 114 tests and 51 browser checks passed on 24 December 2026. Shopify, Books, Resend, Shippo, Supabase Auth and Supabase Storage were played by a local test server.

The screens and the API are separate apps. The browser checks run them as two servers, with no secret and no database address given to the screens. Other systems can use the API with a key (`CONNECTING.md`); this was tested with our own requests, not with a real ServiceNow or any other outside system.

## Verified against provider test environments

None. The one outside check: every Shopify request, variables included, is validated against Shopify's published 2026-10 schema. That proves the shape of the requests, not how a store behaves.

## Waiting for credentials

- Supabase: the first four migrations are applied (24 December 2026, free plan) and match the files. `20261224000500_queue_privacy.sql` and `20261224000600_api_clients.sql` are not applied yet, and this version of the API needs them. 63 tables, all with row level security; anonymous visitors read nothing, browsers write nothing, file storage is private. Still to do: turn off public sign-up, set the minimum password length to 10, real sign-in and real file storage. The history in Supabase uses the time each file was applied, not the number in its name, so align it with `supabase migration repair` before anyone runs `supabase db push`
- Shopify: a development store and app
- Resend, for invitations and password emails. Until then, invitation links are shown on screen to copy
- Shippo, for buying labels. Tracking numbers can be typed in without it
- GitHub: creating the repository
- Vercel: the project `alankara` exists for the screens. It needs `API_URL` and the root folder `apps/web`. The project `alankara-api` does not exist yet; its settings are in the README. Nothing is deployed

## Waiting for external API contracts

- Druthion Books. `BOOKS_API.md` is a proposal

## Ready for production

Nothing is declared production-ready yet.

## Before production

1. Apply migrations to a Supabase project that is not live, and run through `DEFINITION_OF_DONE.md` by hand.
2. Complete the development store list in `SHOPIFY.md`.
3. Agree the Books contract and confirm each event posts the right entry.
4. Send a real invitation and password email. Buy one test label.
5. Set up the frequent scheduler (README, step 6).
6. Have an accountant check landed cost, exchange differences and sales tax. Have a customs broker check import rules for each product type.

## Known limits

- One business per installation.
- One reservation warehouse per order. An order is not split across warehouses.
- Orders over 100 lines are refused with a clear error. Products publish up to 100 variants.
- Sales figures treat every order as US dollars.
- PDFs use a font without Telugu or Hindi letters. Unknown letters print as a box. Screens and labels are not affected.
- The label price stored is the one shown when you bought it. Later carrier adjustments are not imported.
- Notes in the admin are visible to every administrator and procurement user.

## Not built

- Sending our events to other systems. They have to ask the API
- Direct storefront, Stripe checkout, loyalty points, customer chat, sales opportunities (see `REQUIREMENTS.md`)
- Carrier tracking updates. Delivery is marked by hand
- Camera barcode scanning. A USB or Bluetooth scanner works in the search box
