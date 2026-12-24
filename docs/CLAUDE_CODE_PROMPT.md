# Prompt for Claude Code

Open this folder in a terminal, run `claude`, sign in to both servers with `/mcp` (supabase, vercel), then paste everything under the line. It works in stages and stops where only you can act.

---

You are taking Alankara from "tested on one computer" to "running on real accounts". The code is written and its local tests pass. Your job is to connect it, prove it against the real services, and fix what the real services reveal. Do not rebuild what exists.

Read `CLAUDE.md`, `docs/STATUS.md` and `docs/DEFINITION_OF_DONE.md` first. The "Never" and "Ask the owner first" lists in `CLAUDE.md` apply to every stage.

Work one stage at a time. At the end of each stage: run its check, show me the result, update `docs/STATUS.md`, commit, and tell me what you need from me for the next one. If a stage is waiting for me, go on with any later stage that does not depend on it. Never ask me to paste a secret in chat; tell me the exact page to copy it from and the exact place to put it.

## Known accounts

| Service  | What exists                                                                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel   | Team `alankar-jewelerries`, project `alankara` (`prj_r6IV5wqqm7RZjMFz8RCnI7L0cjkB`), address https://alankara-app.vercel.app. Nothing deployed yet |
| Supabase | Project `egrhjhcmwpxrbjgqxgxy`, us-east-2, Postgres 17. It had no tables when last checked                                                         |
| GitHub   | No repository for this app yet                                                                                                                     |

## Stage 0. Local check

1. Node 22. `npm ci`. If `node_modules` is broken, delete it and install again.
2. Start a local Postgres 17, for example `docker run -d --name alankara-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 5433:5432 postgres:17`, and set `TEST_DATABASE_URL=postgres://postgres@localhost:5433/postgres`.
3. Run format, lint, typecheck, `npm test`, `npx playwright install chromium`, `npm run test:e2e`.

Check: everything passes. If not, find the cause before changing code.

## Stage 1. GitHub

1. Make sure `git config user.email` is my own GitHub email. Vercel can refuse a deployment whose last commit is by someone outside the team.
2. If I have not pushed yet: `gh repo create alankara --private --source=. --push`. Never push to `Druthion-Website-V1`.
3. Protect `main`: pull request and the `check` job required. If my GitHub plan does not allow this on a private repository, say so and move on.

Check: the CI run on `main` is green. The `deploy` job is skipped, which is right for now.

## Stage 2. Supabase, through MCP

1. List tables and migrations. If the project is not empty, stop and show me what is there.
2. Show me a short summary of the four files in `supabase/migrations` and ask me for a yes.
3. After my yes, apply them unchanged and in order with `apply_migration`, each named after its file without the number. MCP records its own version numbers. So that `supabase db push` works later, compare `list_migrations` with the file names and correct the history with `npx supabase migration repair`.
4. Run `get_advisors` for security and for performance. Fix real findings in a new migration file, with my yes. Explain any you leave.
5. Confirm by query: row level security is on for every table in `public`; the `documents` bucket is private; `anon` can read nothing.
6. Ask me to turn off "Allow new users to sign up" in Authentication and to set the minimum password length to 10.

Check: table count, policies and bucket match the files, and the advisors show nothing unexplained.

## Stage 3. Vercel settings and first deployment

1. Two Vercel projects: `alankara` (root folder `apps/web`) and `alankara-api` (root folder `apps/api`). README, "Put it online", lists the settings of each. On `alankara` set with MCP, for Production only: `API_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (both public, read them from the Supabase MCP). On `alankara-api`: `NEXT_PUBLIC_SUPABASE_URL`, `API_URL` and `APP_URL=https://alankara-app.vercel.app`. `BUSINESS_TIMEZONE` and `SHOPIFY_API_VERSION` are already there.
2. Ask me to type these in Vercel, project `alankara-api`, as Sensitive, Production only: `SUPABASE_SECRET_KEY`, `DATABASE_URL` (Supabase, Connect, Transaction pooler, port 6543), `CRON_SECRET` (random, 32 characters).
3. Leave Preview without database settings. A preview must never write to the live database.
4. Ask me to create a Vercel token and save it in GitHub as the secret `VERCEL_TOKEN`, and to add the repository variables `API_URL`, `VERCEL_API_PROJECT_ID` and `DEPLOY_ENABLED` = `true`.
5. Re-run the workflow on `main`.

Check: the `api` and `web` jobs pass, including their checks on the live addresses. If the site asks for a Vercel login, look at Deployment Protection: both production addresses must be public for suppliers, Shopify and other systems. Ask me before changing it.

## Stage 4. First administrator and settings

1. Help me make `apps/api/.env.local` with the same values; I type the secrets. Then `npm run admin:create -- MY-EMAIL "MY NAME"` and I open the link myself.
2. Walk me through Settings: business details, INR rate, tolerances, warehouse, staff.
3. Set up the five-minute scheduler from README, step 6. I type the secret in the SQL editor myself.

Check: I am signed in; `/admin` opens; `cron.job_run_details` and `net._http_response` show the job answering 200.

## Stage 5. Buying side on real services

Run steps 1 to 17 of `docs/DEFINITION_OF_DONE.md` with me on the live address, using test records. Pay attention to what was only simulated before: password links, photo and document upload to Supabase Storage, private file links, connections through the pooler, time limits on Vercel.

Check: each step ticked with the date, or a fix with a new test that fails without it.

## Stage 6. Shopify development store

Use a development store, never my live store.

1. Guide me through "Setup" in `docs/SHOPIFY.md`. I create the app and type its values in Vercel. Redeploy.
2. Finish every line under "Check on a development store first" in that file.
3. Run steps 18 to 23 and the extra order scenarios. Use Shopify's test payments.

Check: free stock agrees on both sides after every scenario, and each fix has a test.

## Stage 7. Email

I add a domain in Resend and its DNS records, then type `RESEND_API_KEY` and `EMAIL_FROM` in Vercel. Send one invitation and one password email to an address I own.

Check: both arrive, the links work once, and Resend shows them as delivered.

## Stage 8. Shipping labels

I type a Shippo **test** token. Buy a test label, ship with it, and see its tracking number in Shopify.

Check: a double click buys one label. Going to a live token is my decision.

## Stage 9. Druthion Books

The contract in `docs/BOOKS_API.md` is our proposal. Do not guess and do not pretend.

1. Ask me for the Books API documentation or its owner. Compare it with the proposal and list the differences.
2. Change only `apps/api/src/integrations/books/adapter.ts` and `booksEnvelope` in `apps/api/src/services/jobs.ts`.
3. Test with a Books test company, then run steps 24 and 25.

Until then, events must stay visible as waiting on the Books sync page.

## Stage 10. Before real use

1. Vercel: the Hobby plan is for personal, non-commercial use. Ask me to move to Pro before the shop uses this for business.
2. Supabase: tell me which backups my plan includes, and practise one restore into a separate project.
3. Run the whole definition of done once more from start to end, without fixing anything on the way.
4. List what an accountant and a customs broker still need to confirm (`docs/STATUS.md`).
5. Remove the test records, or start clean in a new project. Ask me which.

## Final report

Use these headings and put each item under one only: Implemented and tested locally. Verified against provider test environments. Waiting for credentials. Waiting for external API contracts. Ready for production. Remaining blockers.
