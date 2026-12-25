# Architecture

## Today and after

Two apps and one database, as now. New parts are marked.

```mermaid
flowchart TB
  C[Customer's browser]
  Y[You]
  subgraph WEB[apps/web]
    S[NEW: customer website]
    A[Admin and supplier screens]
  end
  subgraph API[apps/api]
    P[NEW: public store routes<br/>read published products, start checkout]
    R[Existing routes, signed in]
    V[Services: all business rules]
    G[NEW: next-step guide]
  end
  subgraph DB[Supabase]
    W[NEW: public views<br/>no cost, no supplier]
    T[Tables]
    F[Private files]
    M[NEW: public product photos]
  end
  X[Shopify payment page]
  K[NEW: practice checkout<br/>demo only]
  B[Druthion Books]
  C --> S --> P
  Y --> A --> R
  P --> W --> T
  P --> V
  R --> V --> T
  V --> G
  V --> F
  V --> M
  C --> X
  C --> K
  X -- signed message --> R
  K -- signed message --> R
  V -- outbox --> X
  V -- outbox --> B
```

Your website opens at `/` and Admin stays at `/admin`. Today `/` sends you to Admin. When you buy a domain, `yourshop.com` can show the website and `admin.yourshop.com` the admin, without a rebuild.

## Three ways to build the website

|                                       | A. Shopify's own theme | **B. Your website, Shopify payment page** | C. Your website and your own payment |
| ------------------------------------- | ---------------------- | ----------------------------------------- | ------------------------------------ |
| Customer sees                         | A Shopify theme        | Alankara, then Shopify's page to pay      | Alankara all the way                 |
| Filters by fabric, border, stone      | Limited by the theme   | As you described                          | As you described                     |
| Card data, fraud, tax, discount codes | Shopify                | Shopify                                   | You, with Stripe and a tax service   |
| Uses what is already built            | Yes                    | Yes: the Shopify order import             | No: that work is left aside          |
| Work                                  | Least                  | Middle                                    | Most                                 |
| Monthly cost to sell for real         | Shopify plan           | Shopify plan                              | No plan, but fees and a tax service  |
| Can be tried without a store          | No                     | Yes, with the practice checkout           | Yes                                  |

**I recommend B.** It gives you your own website, and the risky parts (cards, tax, fraud) stay with a company that does only that. It is also the only one that matches your two rules: use the existing payment design, and do not build a second checkout. Changing to C later replaces one part, the payment provider.

Two things to know about B:

- Shopify does not let another website take the card itself, so the customer [moves to Shopify's page](https://shopify.dev/docs/storefronts/headless/building-with-the-storefront-api/cart/migrate-to-cart-api) for address, shipping and payment.
- The Headless channel may need the Basic plan or higher. [Shop owners report this](https://community.shopify.com/t/make-the-headless-app-available-on-the-starter-plan-5-is-it-possible/630935), but I found no official page saying so. I will check it on your development store before you pay for anything.

## From cart to order

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Website
  participant A as API
  participant P as Shopify or practice
  participant D as Admin
  C->>W: Go to checkout
  W->>A: Products, quantities, one-time key
  A->>A: Published? In stock? Price?
  A->>P: Create cart
  P-->>A: Payment page address
  A-->>C: Open payment page
  C->>P: Address, shipping, pay
  P->>A: Signed message: order paid
  A->>A: Check signature, make order once, hold stock
  A-->>D: Order appears, next step Start picking
  C->>W: Track order
  W->>A: Is my order there?
  A-->>C: Status and private link
```

Both providers have the same two duties: create a payment page, and send a signed message. Everything after the message is the import you already have (`syncChannelOrder`), so the practice checkout tests the real path. It is off unless the database is marked as demo.

**After a real payment, Shopify shows its own confirmation page and sends its own email.** The thank-you page in the pictures is what the practice checkout shows, and what the customer sees on coming back to your website in the same browser. You add one link, "Track your order", to Shopify's email. It opens your tracking page.

Shopify's email carries Shopify's order number. Admin shows both numbers, and the tracking page accepts either.

If Shopify's price for the cart differs from ours, for example as a sale starts, the right price is sent and the cart is tried once more. If it still differs, checkout stops. The customer is never charged a price the website did not show.

Products go to Shopify's Headless channel only, not to its own Online Store. Otherwise there would be a second public shop, and a product you unpublish could still be bought there. Today's code publishes to the Online Store, so this changes. Unpublishing removes the product from Shopify's channel too.

## Who owns what

| Information                                 | Owner                                            | Copied to                          |
| ------------------------------------------- | ------------------------------------------------ | ---------------------------------- |
| Products, prices, photos, stock             | Alankara                                         | Shopify                            |
| Cart, payment, tax, discount codes, refunds | Shopify                                          | Alankara reads the result          |
| Orders                                      | Shopify creates, Alankara keeps the working copy |                                    |
| Picking, parcels, tracking                  | Alankara                                         | Shopify, which emails the customer |
| Accounting                                  | Druthion Books                                   |                                    |
| Users, roles and access, later              | Druthion One Admin Hub                           |                                    |

## Public data

Visitors are not signed in, so protection cannot depend on a screen hiding a field.

- The public routes read special views that hold only published products and public fields. Cost, supplier, margin and notes are not in them.
- They connect with a database role that can read those views and nothing else.
- Requests are limited per visitor, and stock is shown as "Only 3 left" or "In stock", not as an exact large number.
- Originals and invoices stay in the private storage. Publishing makes smaller public copies in a separate one. Unpublishing deletes the copies and keeps the originals.
- An order opens only with a private link that expires. Entering a number and email never opens it: it sends a new link to the email on the order. The answer is the same whether or not they match, and tries are limited.

Pages are kept ready for a short time so the website is fast. Publishing, a price change or a stock change refreshes them. The cart and checkout always read fresh data.

## The next-step guide

Plain functions in the service layer, one for each kind of record. No tables, no engine, nothing to configure. A record's answer gains one field:

```json
{
  "guide": {
    "recordType": "order",
    "recordId": "…",
    "currentStatus": "payment_confirmed",
    "completedActivities": ["ordered", "paid"],
    "recommendedAction": {
      "key": "start_picking",
      "label": "Start picking",
      "reason": "Paid. Both units are held."
    },
    "secondaryActions": [{ "key": "print_picking_list", "label": "Print picking list" }],
    "blockingIssues": [],
    "pendingActivities": ["picked", "packed", "shipped", "delivered"]
  }
}
```

It is worked out on every read, so it is never out of date. The dashboard counts records with the same conditions. Adding a field does not break other companies that use the API.

## Ready for the Druthion One Admin Hub

Sign-in, roles and permissions go through one small part of the code. Today it reads Supabase sign-in and the `staff_roles` table. Later it can read the Hub.

| The Hub sends         | Alankara uses today                                |
| --------------------- | -------------------------------------------------- |
| User ID               | `profiles.id`                                      |
| Organization ID       | `businesses.id`. One company for each installation |
| Application ID        | The fixed name `alankara`                          |
| Session               | Supabase session                                   |
| Roles and permissions | `staff_roles`, checked in the services             |

I will write this contract down and keep the code behind it. I will not build the Hub's side or guess its API.

## Demo data stays apart

`businesses.is_demo` is set by hand in the database, and no screen can change it. The generator, the reset and the practice checkout read it on the server and refuse without it. A demo database holds no Shopify, email or shipping keys, so nothing can leave it.

History and stock movements cannot be deleted today, and that stays true in your real database. Only a database marked as demo gets a way to remove them, for one batch at a time.

**Your computer gets its own database first, before anything else is built.** `npm run dev` starts a private Postgres inside the project folder, with a local stand-in for sign-in and files. It never reads the address of your Supabase project. The API also refuses to start in development against a database that is not on your computer. Reaching the real one from your computer takes a different command, `npm run dev:hosted`, and nothing in this plan uses it. No second Supabase project is needed for development.

## Drafts and published versions

What you edit and what customers see are two different things.

```mermaid
flowchart LR
  E[You edit] --> D[Draft<br/>products, site content]
  D -- Preview, only you --> V[Preview]
  D -- Publish Changes --> P[New version<br/>publications]
  P --> W[Website]
  S[Live stock] --> W
  P -- Restore --> D
```

Publishing copies the public fields into a new row of `publications`. The website reads only the live row, plus live stock. So an unfinished edit cannot leak, every version is kept, and going back is one click. Restoring puts an old version into the draft; you still press Publish.

Private originals stay when a product is unpublished. Only the public copies are removed.

## Stock: who decides

Alankara owns the count. Free to sell is what is on the shelf, minus units held by orders, minus safety stock.

- Holding units locks the stock row, so two orders cannot take the same last piece.
- On Shopify the last piece is decided by Shopify's own stock, which we set after every change. If both sides still sell it, the order arrives marked "Short of stock" and is never shipped or counted twice.
- Messages from Shopify are checked, stored and handled once. If one is lost, the five-minute check reads recent orders, and a daily comparison corrects stock. Each difference is shown to you.

## Configurable fields

Fields, choices, layouts and status words are rows in tables, read by the forms, lists, website and reports. Answers are kept on the record itself, in one `details` column, and the server checks them against the field's definition. Built-in columns that rules depend on (price, stock, SKU, status) are not configurable fields and cannot be hidden or removed.

## What changes in the database

28 new tables, 50 new columns and one more order channel. Nothing is removed or renamed, and existing records stay valid. One rule is relaxed: a supplier credit may exist after its bill is fully paid. The old category text is turned into category records. A few status steps are added: a supplier can be created as active, and a quick purchase can go from draft to accepted. See the [data dictionary](04-data-dictionary.md).

Each part of the work brings its own migration file. I test it on a copy and ask before it goes to your real project.

## What could go wrong

| Risk                                      | What I do about it                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shopify and Alankara show different stock | Compare on each sync, show Conflict, never overwrite silently                                                                                                                                                                                                                                                                                                 |
| Paid, but the message is late or lost     | Shopify is also asked for recent orders once a day, as today. The five-minute schedule in the README becomes part of the setup, because the daily job is too slow for a shop                                                                                                                                                                                  |
| Free plan limits of Vercel and Supabase   | Small photos and ready-made pages. Free Supabase projects pause when unused, which suits a demo and not a live shop. Vercel's free plan does not allow commercial use, so plan for a paid one before you sell                                                                                                                                                 |
| Wrong import or labeling claims           | Fiber content, origin and children's certificates have fields. [Children's products need a certificate filed electronically since July 8, 2026](https://www.foley.com/insights/publications/2026/05/cpsc-efiling-begins-july-2026importers-of-consumer-products-are-you-ready/). Ask your customs broker before importing, because I cannot give legal advice |
