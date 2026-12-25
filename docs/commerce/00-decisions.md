# Decisions of December 25, 2026

What you approved and corrected after reading the first version. Where an older sentence disagrees, this page wins.

## Approved

1. Your own website, with Shopify's page for payment.
2. One administrator. The button says **Approve & Publish**, and the history keeps the approval and the publication as two events.
3. Sold-out products stay visible, with a setting to hide one product.
4. A separate database for practice and demo data.

## Corrected

| Subject            | Now                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Order of work      | A separate database on your computer comes first                                                                                   |
| Settings           | Configurations for fields, choices, forms, lists, filters and status words are back                                                |
| Screens            | Working screens only. No picture, dead button or fixed number                                                                      |
| Steps              | One stepper everywhere, every step can be opened again, nothing typed is lost                                                      |
| Published products | Edits stay in a draft until Publish Changes. Earlier versions can be restored                                                      |
| Without Shopify    | Only as Coming Soon, when you choose it. Never a buy button that cannot work                                                       |
| GST                | Split into claimable and not claimable. Only the second adds to cost                                                               |
| Finding an order   | A private link that expires, or a new link by email. Number and email alone never open it                                          |
| Low stock          | Counted from what is free to sell: shelf, minus held, minus safety stock. "Only n left" at 3 or fewer. Exact numbers are a setting |
| Copying a product  | Leaves out SKU, barcode, stock, orders, numbers from other systems and the published state                                         |
| Books              | Queued, Sent, Accepted by Books and Failed are shown apart. "Posted" is shown only when Books says so                              |
| Bills              | Reading a bill sits behind one interface. The AI service is one way, typing and pasting are the others                             |
| First page         | The assistant's box comes first, your numbers below. The eight menu items and all screens stay                                     |

## Website direction

You asked me to choose one of the six in your file. I chose **F, drawn by hand**: _muggu_, the line drawings made at the door of a Telugu home, drawn for this site in Alankara's own colors. Reasons: nobody else has it, it says where the goods come from, and thin lines leave your photos as the strongest thing on the page. It also weighs almost nothing, which helps search engines and phones.

## Still needs your yes, each time

- A migration on your real Supabase project. You review the [data dictionary](04-data-dictionary.md) first.
- A second Supabase project, a paid plan, a live key, anything on a live shop.
- Pushing to `main`, because that deploys.

## Only you can give

An AI key, a Shopify development store, real photos, the text of your policies, the number of days for returns, and commercial hosting before you sell: Vercel's free plan does not allow commercial use.
