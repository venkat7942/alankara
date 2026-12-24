# Angadi Commerce

Buying from Indian suppliers, US warehouse, landed cost, Shopify sales and hand-off to Druthion Books, in one service. Read `docs/STATUS.md` first: it says what is tested and what still needs real accounts.

- Admin: `/admin`
- Supplier portal: `/supplier`
- API: `/api/v1`, described in `docs/API_CONTRACTS.md`

To finish the setup with Claude Code, use `docs/CLAUDE_CODE_PROMPT.md`. To check the result, use `docs/DEFINITION_OF_DONE.md`.

## Run it on your computer

Needs Node.js 22 or newer and a Supabase project (or Docker with `npx supabase start`).

```
npm install
cp .env.example .env.local        # fill in the Supabase values and APP_URL
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase db push              # creates every table and rule
npm run admin:create -- you@example.com "Your name"
npm run dev
```

`admin:create` prints a link to choose your password. Both scripts read `.env.local`. For sample suppliers and products on a development database: `npm run seed:dev -- --yes`.

## Put it online

1. **GitHub.** Create an empty private repository named `angadi-commerce`, then `git remote add origin YOUR-URL` and `git push -u origin main`. The checks run by themselves.
2. **Supabase.** Use a project that holds nothing else. Run `npx supabase db push` as above. In Authentication, turn off "Allow new users to sign up": people join only by invitation.
3. **Vercel.** The project `angadi-commerce` exists. Add every variable from `.env.example` that you use, for Production, with `APP_URL=https://angadi-commerce.vercel.app`. In GitHub add the secret `VERCEL_TOKEN` and the variable `DEPLOY_ENABLED` = `true`. From then on every push to `main` that passes the checks goes online. For another Vercel project, change the IDs in `.github/workflows/ci.yml`.
4. **First sign-in.** Run `admin:create` with the production values, then open Settings: business details, an INR rate, your warehouse.
5. **Connections.** Shopify: `docs/SHOPIFY.md`. Books: `docs/BOOKS_API.md`. Email: a Resend key and a verified domain. Labels: a Shippo token.
6. **Scheduler.** Work is sent right after each action. The daily job in `vercel.json` compares both sides and catches what was missed; the free Vercel plan runs jobs only once a day. To retry failures within minutes, run this in the Supabase SQL editor (turn on the `pg_cron` and `pg_net` extensions first):

```sql
select vault.create_secret('YOUR-CRON-SECRET', 'angadi_cron');
select cron.schedule('angadi-frequent', '*/5 * * * *', $$
  select net.http_get('https://YOUR-APP.vercel.app/api/v1/jobs/frequent',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'angadi_cron')), timeout_milliseconds := 55000);
$$);
```

## Checks

```
npm run format:check && npm run lint && npm run typecheck
npm test                # needs TEST_DATABASE_URL, a Postgres server where databases can be created
npm run test:e2e        # builds the app and drives it in a browser
```

Tests create and drop databases named `angadi_*`. Never point `TEST_DATABASE_URL` at a real project.
