# Alankara

Buying from Indian suppliers, US warehouse, landed cost, Shopify sales and hand-off to Druthion Books. Two apps in one repository: the screens (`apps/web`) and the API (`apps/api`). Read `docs/STATUS.md` first: it says what is tested and what still needs real accounts.

- Admin: `/admin`
- Supplier portal: `/supplier`
- API: `/api/v1`, described in `docs/API_CONTRACTS.md` and `docs/openapi.json`
- Connecting another system: `docs/CONNECTING.md`

Can the shop open? `docs/readiness/go-live-readiness.md`. Your day in the app: `docs/readiness/daily-operations.md`.

To finish the setup with Claude Code, use `docs/CLAUDE_CODE_PROMPT.md`. To check the result, use `docs/DEFINITION_OF_DONE.md`.

## Run it on your computer

Needs Node.js 22 and nothing else.

```
npm install
npm run dev
```

It prints the address and a practice login. Database, sign-in and files are private to this folder (`.local`), so nothing you do here touches your real records, and no Supabase project, key or Docker is needed. Emails are not sent: their links appear in the terminal. To start again from nothing: `npm run dev -- --reset`.

The optional assistant key is the only thing read from `apps/api/.env.local` here.

### Working on the real database from your computer

Rarely needed. `npm run dev:hosted` uses the Supabase project named in `apps/api/.env.local` and `apps/web/.env.local`, and says so. The API refuses to start in development on any other remote address.

```
cp apps/api/.env.example apps/api/.env.local   # fill in the Supabase values
cp apps/web/.env.example apps/web/.env.local   # fill in the two public Supabase values
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase db push              # creates every table and rule
npm run admin:create -- you@example.com "Your name"
npm run dev:hosted
```

`admin:create` prints a link to choose your password.

## Put it online

1. **GitHub.** Create an empty private repository named `alankara`, then `git remote add origin YOUR-URL` and `git push -u origin main`. The checks run by themselves.
2. **Supabase.** Use a project that holds nothing else. Run `npx supabase db push` as above. In Authentication, turn off "Allow new users to sign up": people join only by invitation.
3. **Vercel.** Two projects from this repository, with settings for Production only. Previews stay without them, so a preview can never write to the live database.

   |             | Screens: `alankara`                                                                                | API: `alankara-api`                                                                                                                                                                        |
   | ----------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | Root folder | `apps/web`                                                                                         | `apps/api`                                                                                                                                                                                 |
   | Settings    | `API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `BUSINESS_TIMEZONE` | `API_URL`, `APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `BUSINESS_TIMEZONE`, and as Sensitive `DATABASE_URL`, `SUPABASE_SECRET_KEY`, `CRON_SECRET` and the Shopify, Books, Shippo and email keys |

   In GitHub add the secret `VERCEL_TOKEN` and the variable `DEPLOY_ENABLED` = `true`. From then on a push to `main` that passes the checks deploys both apps, the API first.

   Apply a new migration before you push the code that needs it.

4. **First sign-in.** Run `admin:create` with the production values, then open Settings: business details, an INR rate, your warehouse.
5. **Connections.** Shopify: `docs/SHOPIFY.md`. Books: `docs/BOOKS_API.md`. Email: a Resend key and a verified domain. Labels: a Shippo token.
6. **Scheduler.** Work is sent right after each action. The daily job in `apps/api/vercel.json` compares both sides and catches what was missed; the free Vercel plan runs jobs only once a day. To retry failures within minutes, run this in the Supabase SQL editor (turn on the `pg_cron` and `pg_net` extensions first):

```sql
select vault.create_secret('YOUR-CRON-SECRET', 'alankara_cron');
select cron.schedule('alankara-frequent', '*/5 * * * *', $$
  select net.http_get('https://YOUR-API.vercel.app/api/v1/jobs/frequent',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'alankara_cron')), timeout_milliseconds := 55000);
$$);
```

## Checks

```
npm run format:check && npm run lint && npm run typecheck
npm test                # needs TEST_DATABASE_URL, a Postgres server where databases can be created
npm run test:e2e        # builds both apps and drives them in a browser
```

Tests create and drop databases named `alankara_*`. Never point `TEST_DATABASE_URL` at a real project.
