# Status

## Implemented and tested locally

All ten phases in `REQUIREMENTS.md`, except the items under "Not built". Tested on Postgres 16 with the real migrations. Shopify, Books, Resend, Shippo, Supabase Auth and Supabase Storage were played by a local test server.

## Verified against provider test environments

None. The one outside check: every Shopify request, variables included, is validated against Shopify's published 2026-10 schema. That proves the shape of the requests, not how a store behaves.

## Waiting for credentials

- Supabase: applying the migrations, real sign-in and real file storage
- Shopify: a development store and app
- Resend, for invitations and password emails. Until then, invitation links are shown on screen to copy
- Shippo, for buying labels. Tracking numbers can be typed in without it
- GitHub: creating the repository
- Vercel: the project `angadi-commerce` exists and is empty. It needs the secrets, a deploy token and the first deployment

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

- Direct storefront, Stripe checkout, loyalty points, customer chat, sales opportunities (see `REQUIREMENTS.md`)
- Carrier tracking updates. Delivery is marked by hand
- Camera barcode scanning. A USB or Bluetooth scanner works in the search box
