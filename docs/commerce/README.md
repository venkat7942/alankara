# Alankara: from purchase to customer website

For your review. Nothing here is built yet, and no code or database has changed.

Read in this order. The first and the last take about ten minutes together and are enough to tell whether I understood you.

|     | Document                                                 | What it answers                                                                   |
| --- | -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1   | [Intent](01-intent.md)                                   | What I understood, what I will not do, where your prompts disagree                |
| 2   | [Specification](02-spec.md)                              | What you have, what is missing, every feature and rule, and how it will be tested |
| 3   | [Architecture](03-architecture.md)                       | How the website, cart, payment and order fit into the app you have                |
| 4   | [Data dictionary and ER diagrams](04-data-dictionary.md) | Every new table and field, compared with Zoho, Shopify and the standards          |
| 5   | [Tables you have today](05-existing-tables.md)           | The 65 existing tables, for reference                                             |
| 6   | [Screen changes](06-ui-changes.md)                       | Pictures of the proposed screens                                                  |

## Decisions I need from you

|     | Question                                     | My recommendation                                                                                                                                |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Where do customers pay?                      | Your own website, with Shopify's secure payment page for the last step. See [the three ways](03-architecture.md#three-ways-to-build-the-website) |
| 2   | Is one person enough to approve and publish? | Yes. You approve your own products with one extra click. A second approver can be switched on in Settings                                        |
| 3   | What happens to a sold-out product?          | It stays visible as Sold out, and you can hide it product by product                                                                             |
| 4   | Where does demo data live?                   | In a second, free Supabase project, never in your real one                                                                                       |

Saying "go with your recommendations" answers all four.

## Smaller choices I made

Tell me if any of these is wrong. The reasons are in the documents.

- Tax on an Indian bill counts as part of the cost of the goods.
- Goods you carry in a suitcase still go through the import check.
- Products are sold through your website only, not also through Shopify's own shop page.
- Selling at zero stock is not possible.
- A crossed-out price is always your real regular price.
- Customers can ask to cancel or return. You decide each time.

## What I need from you, and when

| When                        | What                                                                                                | Why                                                                                  |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Now                         | Your go-ahead, or your corrections                                                                  | Nothing is built before it                                                           |
| Before the demo is online   | A yes to create a second free Supabase project                                                      | Demo records must not mix with real ones. On my side I can build and test without it |
| Before each database change | A yes to apply it to your real project                                                              | Your standing rule                                                                   |
| Before the Shopify test     | A Shopify development store, with the app from [SHOPIFY.md](../SHOPIFY.md) and the Headless channel | To prove payment with Shopify's own test cards                                       |
| Before opening the shop     | Your real product photos                                                                            | I will not copy photos from other shops                                              |
| Before opening the shop     | Your shipping, return, privacy and terms text                                                       | These bind you legally, so I write drafts and you approve them                       |
| Before opening the shop     | A paid Shopify plan                                                                                 | Real payments need one. Everything before that is free                               |
| Still open from last time   | The `VERCEL_TOKEN` secret in GitHub                                                                 | Without it nothing reaches Vercel                                                    |
