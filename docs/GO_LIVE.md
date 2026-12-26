# Go live and check it

From "the code is on GitHub" to "a customer ordered a product and we shipped it". Tick each step with a date.

## 1. Intent

The owner can add a few products with photos and details, see them in the online store, place an order at checkout, and follow that order to delivery.

## 2. Spec: done means

| #   | Result                                                                                  | Part |
| --- | --------------------------------------------------------------------------------------- | ---- |
| 1   | Both links open without a Vercel login, and the API answers                             | B    |
| 2   | The owner signs in as administrator                                                     | C    |
| 3   | Three products exist with a photo, details, stock and price                             | D    |
| 4   | The three products show in the Shopify store with the same photo, price and stock       | E    |
| 5   | A test checkout makes one order in Alankara, and free stock drops by the amount ordered | F    |
| 6   | The order is packed and shipped, and Shopify shows the same tracking number             | F    |

Not part of this: real card payments, emails, bought labels, Druthion Books, a supplier's own purchase flow. `DEFINITION_OF_DONE.md` covers those.

## 3. Architecture in short

- **Alankara** (https://alankara-app.vercel.app) is for the team and suppliers. Products, stock and prices are entered here.
- **The API** (https://alankara-api.vercel.app) holds every rule and talks to Supabase and Shopify.
- **The Shopify store is the website customers see.** Cart, checkout and payment happen there. Alankara has no shop page of its own.

Product: Alankara → API → Shopify store. Order: Shopify checkout → message to the API → Alankara. Tracking: Alankara → API → Shopify.

## 4. Steps

**Owner only** marks a step with a password or a key. Do not give those to an assistant or paste them in a chat.

### A. Settings (owner only)

1. Vercel, project `alankara-api`, Settings, Environment Variables. Add these for **Production only**, marked **Sensitive**:
   - `SUPABASE_SECRET_KEY`: Supabase, Project Settings, API Keys, the key starting `sb_secret_`
   - `DATABASE_URL`: Supabase, Connect, Transaction pooler, port 6543, with your database password in it
   - `CRON_SECRET`: 32 random characters
2. Vercel, Account Settings, Tokens. Create a token for your team with an end date.
3. GitHub, repository `alankara`, Settings, Secrets and variables, Actions. Secret `VERCEL_TOKEN` = that token. Then variable `DEPLOY_ENABLED` = `true`.
4. Supabase, Authentication: turn off "Allow new users to sign up" and set the minimum password length to 10.

### B. Deploy

1. GitHub, Actions, the latest **CI** run on `main`, **Re-run all jobs**. `check`, `api` and `web` must all turn green.
2. Open https://alankara-api.vercel.app/api/v1/health. Expect `{"data":{"ok":true}}`.
3. Open https://alankara-api.vercel.app/api/v1/orders. Expect a refusal (401), not data.
4. Open https://alankara-app.vercel.app in a private window. Expect the Alankara sign-in page.

If Vercel asks for a login, its Deployment Protection covers the address. Suppliers and Shopify need both addresses open. The owner decides on that change.

### C. First administrator (owner only)

1. Supabase, Authentication, Users, Add user, Create new user. Enter your email and a password of 10 or more characters, and tick **Auto Confirm User**.
2. Supabase, SQL Editor. Put your email in both places and your name in one, then run:

   ```sql
   with me as (
     insert into public.profiles (user_id, email, full_name)
     select id, lower(email), 'YOUR NAME' from auth.users where lower(email) = lower('YOUR-EMAIL')
     on conflict (user_id) do update set active = true
     returning user_id
   )
   insert into public.staff_roles (user_id, role)
   select user_id, 'admin' from me
   on conflict do nothing
   returning user_id, role;
   ```

   Expect one row with `admin`. No row means the email does not match the user from step 1.

3. Sign in at https://alankara-app.vercel.app. Expect the Dashboard with eight modules on the left.

### D. Settings and three products

1. **Settings**: save the business name and legal name. On the **Warehouses** tab, add a warehouse with its address and tick "Use for new orders". A bin named `MAIN` is made with it.
2. **Inventory, Catalog**, "Add a product yourself". Enter name, category, country of origin and description. Set Import compliance to **Cleared** only if you really checked it, and write what you checked. Save product.
3. On the product page, "Add variant": SKU, variant name (for example `Standard`), weight in grams, "For sale" ticked. Save variant.
4. On the same page, upload one to five photos (JPEG or PNG). Expect each photo to appear.
5. **Inventory, Stock**, "Correct a count": the product, bin `MAIN`, units `10`, cost per unit in USD, reason `Opening stock`. Expect On hand 10 and Free 10.
6. **Inventory, Pricing**: choose the product, type a price, "Work it out", then "Set price to ...".
7. Repeat 2 to 6 for two more products.

This is the short way, for stock you already hold. The full way, from a supplier's proposal to a purchase order, is steps 1 to 17 of `DEFINITION_OF_DONE.md`.

### E. Show them in the store

Use a **development store**, never the live one.

1. Shopify Dev Dashboard (https://dev.shopify.com/dashboard): Stores, Create store, type Dev.
2. Same dashboard: Apps, Create app, Start from Dev Dashboard. Release a version with the scopes listed in `SHOPIFY.md`, request the protected customer data named there, and install the app on the dev store.
3. **Owner only.** Vercel, `alankara-api`, Environment Variables, Production: `SHOPIFY_SHOP` (`your-store.myshopify.com`), `SHOPIFY_CLIENT_ID`, and `SHOPIFY_CLIENT_SECRET` as Sensitive. Then re-run the CI run as in B1, so the new values are used.
4. Alankara, **Shopify, Setup**. Expect "Connected to ...". Link the warehouse to a Shopify location, then "Turn on order messages".
5. **Shopify, Products**: "Publish" on each of the three. Expect "Published" with a time after a page refresh.
6. Shopify admin, Online Store: open the store. A dev store always asks visitors for its password, shown under Online Store, Preferences. Expect each product with the same photo, price and description.

### F. Checkout to delivery

1. Shopify admin, Settings, Payments: turn on Shopify's **test payment gateway**. Settings, Shipping: make sure there is a rate for the United States.
2. In the store, add **2** of one product to the cart and check out with a made-up name, a real US address format and an email you own. Pay with the test card details Shopify shows for the gateway. Expect the order confirmation page.
3. Alankara, **Orders**. Expect exactly **one** new order for 2 units, paid. If it is missing after a minute: **Shopify, Setup**, "Import orders from the last 3 days".
4. **Inventory, Stock**. Expect Free 8 for that product. The Shopify stock for it is 8 too.
5. Open the order: "Start picking", "Picked, start packing", "Pack a parcel", "Parcel is packed".
6. "Ship this parcel": carrier `USPS`, tracking number `TEST-0001`, label cost `5`, "Mark as shipped".
7. Shopify admin, the same order. Expect it fulfilled with tracking `TEST-0001`.
8. Alankara, "Mark delivered". Expect On hand 8.

## 5. Prompt for Claude in Chrome

Do parts A and C and step E3 yourself first, and sign in to Alankara and Shopify in that browser. Fill in the product list, then paste this:

```text
Test my Alankara website in this browser. I am already signed in.
App: https://alankara-app.vercel.app   Development store admin: https://admin.shopify.com/store/MY-DEV-STORE

Rules:
- Never read, type, copy or show a password, key, token or connection string. If a page asks for one, stop and tell me.
- Use only the development store named above. If the store is not a development store, stop.
- Do not buy anything, change a plan, invite a person, delete anything or change security settings.
- Click each button once. If something fails, copy the exact message, take a screenshot and stop. Do not work around it.
- Where a value is missing below, ask me. Do not make up compliance checks, costs or prices.

Products:
1. Name: ... | Category: ... | Country: IN | Description: ... | SKU: ... | Variant: Standard | Weight g: ... | Units: 10 | Cost USD: ... | Price USD: ... | Compliance checked: ...
2. ...
3. ...

Steps:
1. For each product: Products > "Add a product yourself" > fill in > Save product. On its page use "Add variant". Then stop and ask me to add the photos, and continue when I say so.
2. Inventory > "Correct a count" > the product, bin MAIN, the units, the cost, reason "Opening stock". Check that Free equals the units.
3. Pricing > choose the product > type the price > "Work it out" > "Set price to ...".
4. Shopify > check that it says Connected and the warehouse is linked > "Publish" for each product > refresh and check that it says Published.
5. Open the online store. Ask me to type the store password. Compare photo, name, description and price of each product with the list.
6. Put 2 of product 1 in the cart and go to checkout. Ask me to fill in the contact and payment page and place the test order.
7. Alankara > Orders. Check there is exactly one new order for 2 units. Inventory: Free must be 2 lower.
8. Open the order > "Start picking" > "Picked, start packing" > "Pack a parcel" > "Parcel is packed" > "Ship this parcel" with carrier USPS, tracking TEST-0001, label cost 5 > "Mark as shipped".
9. Shopify admin > the same order. Check it is fulfilled with tracking TEST-0001. Then Alankara > "Mark delivered".

At the end give me a table: step, what you expected, what you saw, pass or fail.
```

## 6. Record

| Part | Date | Result | Notes |
| ---- | ---- | ------ | ----- |
| A    |      |        |       |
| B    |      |        |       |
| C    |      |        |       |
| D    |      |        |       |
| E    |      |        |       |
| F    |      |        |       |

A failed step gets a fix with a test that fails without it, then the part is run again from its start.

## 7. The test copy

A second Alankara for trying Shopify without touching real records. It has its own free database, its own two Vercel projects and the Shopify development store. Everything in it is practice.

| Part        | Where                                                                    |
| ----------- | ------------------------------------------------------------------------ |
| Screens     | https://alankara-test.vercel.app, Vercel project `alankara-test`         |
| API         | https://alankara-test-api.vercel.app, Vercel project `alankara-test-api` |
| Database    | Supabase project `alankara-test`, all eleven database files applied      |
| Shopify     | Development store `alankara-test`                                        |
| Goes online | On every push to the branch `test`, by `.github/workflows/test-copy.yml` |

Fill in these secrets yourself, in Vercel, project `alankara-test-api`, Settings, Environment Variables. Choose Production only and mark each as Sensitive.

| Name                       | Where to copy it from                                                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_SECRET_KEY`      | Supabase, project `alankara-test`, Project Settings, API Keys, secret key                                                                                       |
| `DATABASE_URL`             | Supabase, project `alankara-test`: reset the database password under Database, Settings, then Connect, Transaction pooler (port 6543), with that password in it |
| `CRON_SECRET`              | Any 32 random letters and digits you make up. Not the one of the live copy                                                                                      |
| `SHOPIFY_CLIENT_ID`        | Shopify Dev Dashboard, app `Alankara test`, Settings                                                                                                            |
| `SHOPIFY_CLIENT_SECRET`    | The same page                                                                                                                                                   |
| `SHOPIFY_STOREFRONT_TOKEN` | Shopify admin of `alankara-test`, Headless, `Alankara Test Headless`, Storefront API, Manage, private access token                                              |

A new value counts after the next deployment: GitHub, Actions, Test copy, open the last run, Re-run all jobs.
