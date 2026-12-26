# Status

## Implemented and tested locally

All ten phases in `REQUIREMENTS.md`, and on the branch `design-system` everything in `commerce/`: the customer website with cart and guest checkout, products in eight steps, quick purchase, payment schedules, disputes, next steps, the assistant, sample data and the readiness check. What is left out is under "Not built".

Tested on Postgres 17 with the real database files on 26 December 2026: 294 automated tests and 192 browser checks passed. Shopify, Books, Resend, Shippo, Supabase Auth, Supabase Storage and the AI model were played by a local test server. The verdict, every check and the defects are in `readiness/`.

The screens and the API are separate apps. The browser checks run them as two servers, with no secret and no database address given to the screens. Other systems can use the API with a key (`CONNECTING.md`); this was tested with our own requests, not with a real ServiceNow or any other outside system.

## Verified against provider test environments

None. The one outside check: every Shopify request, variables included, is validated against Shopify's published 2026-10 schema. That proves the shape of the requests, not how a store behaves.

## Waiting for credentials

- Supabase: all eleven migrations are applied (six on 24, five on 25 December 2026, free plan) and match the files. A copy of the records from before the last five is in the closed schema `backup_20261225`. 96 tables, all with row level security; anonymous visitors read nothing, browsers write nothing, uploaded files are private, and only the resized product photos in the bucket `media` are public. Still to do: turn off public sign-up, set the minimum password length to 10, real sign-in and real file storage. The history in Supabase uses the time each file was applied, not the number in its name, so align it with `supabase migration repair` before anyone runs `supabase db push`
- Shopify: a development store and app
- Resend, for invitations and password emails. Until then, invitation links are shown on screen to copy
- Shippo, for buying labels. Tracking numbers can be typed in without it
- GitHub: the code is at `venkat7942/alankara` (24 December 2026, public by the owner's choice) and the checks run on every push. The steps to go online and test the whole flow are in `GO_LIVE.md`
- Vercel: both projects exist with their root folders and public settings, for Production only: `alankara` (screens, https://alankara-app.vercel.app) and `alankara-api` (https://alankara-api.vercel.app). The three secrets of `alankara-api` are filled in. Both went online on 25 December 2026 from `main`. The live checks passed: health, sign-in page, home page on a computer and a phone, orders refused without a key, forged Shopify messages refused. Nobody has signed in on the live copy as part of these checks

- The assistant: a key in `AI_API_KEY` with `AI_ENABLED=true`. The model it uses by default needs an account that allows 30 days of data retention (`commerce/07-ai-assistant.md`). Without a key its suggestions still work, and it does eleven jobs by question and answer
- Real product photos, and the text for shipping, returns, privacy and terms

## Waiting for external API contracts

- Druthion Books. `BOOKS_API.md` is a proposal

## Ready for production

No. `readiness/go-live-readiness.md` says NOT READY for real customers until the checks with a Shopify development store pass.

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
- Import and export of products, and a screen to change many at once
- Stock-count sessions, a board of orders, a map of shipments, Outlook: agreed for later
- Customer accounts, Stripe checkout, loyalty points, customer chat, sales opportunities (see `REQUIREMENTS.md`)
- Carrier tracking updates. Delivery is marked by hand
- Camera barcode scanning. A USB or Bluetooth scanner works in the search box
