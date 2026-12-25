# Alankara: from purchase to customer website

You approved the direction on December 25, 2026, with corrections. They are in [Decisions](00-decisions.md) and worked into every document here. What is built and proven is in [STATUS](../STATUS.md).

Read in this order. The first and the last take about ten minutes together and are enough to tell whether I understood you.

|     | Document                                                 | What it answers                                                                   |
| --- | -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 0   | [Decisions](00-decisions.md)                             | What you approved and corrected                                                   |
| 1   | [Intent](01-intent.md)                                   | What I understood, what I will not do, where your prompts disagree                |
| 2   | [Specification](02-spec.md)                              | What you have, what is missing, every feature and rule, and how it will be tested |
| 3   | [Architecture](03-architecture.md)                       | How the website, cart, payment and order fit into the app you have                |
| 4   | [Data dictionary and ER diagrams](04-data-dictionary.md) | Every new table and field, compared with Zoho, Shopify and the standards          |
| 5   | [Tables you have today](05-existing-tables.md)           | The 65 existing tables, for reference                                             |
| 6   | [Screen changes](06-ui-changes.md)                       | Pictures of the proposed screens                                                  |
| 7   | [Assistant](07-ai-assistant.md)                          | What it may do, how you confirm, keys and privacy                                 |

## How it was tested

The reports are in [`docs/readiness`](../readiness/go-live-readiness.md): the verdict, every test, the defects, the flow from Admin to the website with pictures, sample data, and your daily guide.

## Smaller choices I made

The reasons are in the documents.

- Tax on an Indian bill is split into claimable and not claimable.
- Goods you carry in a suitcase still go through the import check.
- Products are sold through your website only, not also through Shopify's own shop page.
- Selling at zero stock is not possible.
- A crossed-out price is always your real regular price.
- Customers can ask to cancel or return. You decide each time.

## What I need from you, and when

| When                        | What                                                                                                | Why                                                                                  |
| --------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Before the demo is online   | A yes to create a second free Supabase project                                                      | Demo records must not mix with real ones. On my side I can build and test without it |
| Before each database change | A yes to apply it to your real project                                                              | Your standing rule                                                                   |
| Before the Shopify test     | A Shopify development store, with the app from [SHOPIFY.md](../SHOPIFY.md) and the Headless channel | To prove payment with Shopify's own test cards                                       |
| Before opening the shop     | Your real product photos                                                                            | I will not copy photos from other shops                                              |
| Before opening the shop     | Your shipping, return, privacy and terms text                                                       | These bind you legally, so I write drafts and you approve them                       |
| Before opening the shop     | A paid Shopify plan                                                                                 | Real payments need one. Everything before that is free                               |
| Still open from last time   | The `VERCEL_TOKEN` secret in GitHub                                                                 | Without it nothing reaches Vercel                                                    |
