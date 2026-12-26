# Can the shop open?

|                                                  | Answer on December 25, 2026                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| **Real customers and real payments**             | **NOT READY**                                                                                           |
| **Trying everything on a computer, sample data** | **Ready.** Every part works together, from adding a product to a delivered order, a return and a refund |

In the last full run nothing failed, and no defect of level P0 or P1 is open. The answer is still no, because payment, the order from a real shop, refunds and stock in Shopify have never met a real store. They are **Blocked** until you connect a development store. As agreed, the status stays "not ready" until those checks pass.

## Scores

Readiness % is passed checks divided by all checks. Blocked and untested checks count against the score. Each check counts once, in the module it says most about. "Customers with an account" was left out, because you decided that customers buy as guests.

| Module                   | Total checks | Passed | Failed | Blocked | Not tested | Readiness % | Open defects |
| ------------------------ | ------------ | ------ | ------ | ------- | ---------- | ----------- | ------------ |
| 1. Admin Portal          | 149          | 146    | 0      | 2       | 1          | 98.0%       | 0            |
| 2. Product Management    | 47           | 45     | 0      | 1       | 1          | 95.7%       | 2            |
| 3. Customer Website      | 17           | 14     | 0      | 3       | 0          | 82.4%       | 0            |
| 4. Search and Filter     | 26           | 26     | 0      | 0       | 0          | 100.0%      | 0            |
| 5. Inventory             | 24           | 23     | 0      | 1       | 0          | 95.8%       | 0            |
| 6. Purchase and Supplier | 62           | 61     | 0      | 1       | 0          | 98.4%       | 0            |
| 7. Shipment              | 10           | 9      | 0      | 1       | 0          | 90.0%       | 1            |
| 8. Checkout              | 15           | 12     | 0      | 3       | 0          | 80.0%       | 0            |
| 9. Payment               | 13           | 10     | 0      | 3       | 0          | 76.9%       | 0            |
| 10. Order Fulfillment    | 24           | 21     | 0      | 3       | 0          | 87.5%       | 0            |
| 11. Returns              | 13           | 12     | 0      | 1       | 0          | 92.3%       | 0            |
| 12. Finance              | 29           | 26     | 0      | 2       | 1          | 89.7%       | 2            |
| 13. Mobile               | 11           | 9      | 0      | 0       | 2          | 81.8%       | 0            |
| 14. Security             | 60           | 57     | 0      | 0       | 3          | 95.0%       | 0            |
| **15. Overall**          | 500          | 471    | 0      | 21      | 8          | 94.2%       | 5            |

A high percentage does not mean "open". It counts checks and does not weigh them. The blocked ones below are few and decide everything.

The defects are in the [defect register](defect-register.md), every single check in the [test results](test-results.md).

### What is blocked or not tested

| Module                | Check                                                            | Result     |
| --------------------- | ---------------------------------------------------------------- | ---------- |
| Admin Portal          | Sign-in with the real sign-in service                            | Not tested |
| Admin Portal          | The real AI model understands requests                           | Blocked    |
| Admin Portal          | The real AI model reads a photo of a bill                        | Blocked    |
| Product Management    | Upload to the real file storage                                  | Not tested |
| Product Management    | Product, variants and photos in a real Shopify development store | Blocked    |
| Customer Website      | The website at its public address                                | Blocked    |
| Customer Website      | Real product photos                                              | Blocked    |
| Customer Website      | Text of the policy pages                                         | Blocked    |
| Inventory             | Stock equal in Alankara and a real Shopify store                 | Blocked    |
| Purchase and Supplier | Invitation email reaches a real supplier                         | Blocked    |
| Shipment              | A label from the real Shippo account                             | Blocked    |
| Checkout              | Redirect to the real Shopify checkout                            | Blocked    |
| Checkout              | Price and stock equal at the real checkout                       | Blocked    |
| Checkout              | Shipping and tax at the real checkout                            | Blocked    |
| Payment               | Test payment in the Shopify development store                    | Blocked    |
| Payment               | Declined card in the Shopify development store                   | Blocked    |
| Payment               | A real payment message sent twice counts once                    | Blocked    |
| Order Fulfillment     | Order from a real, signed Shopify message                        | Blocked    |
| Order Fulfillment     | Tracking arrives in the real Shopify order                       | Blocked    |
| Order Fulfillment     | Emails reach a real customer                                     | Blocked    |
| Returns               | Cancel and refund in the Shopify development store               | Blocked    |
| Finance               | Druthion Books accepts the messages                              | Blocked    |
| Finance               | Real Shopify payouts                                             | Blocked    |
| Finance               | Review of the figures by an accountant                           | Not tested |
| Mobile                | A real iPhone and a real Android phone                           | Not tested |
| Mobile                | Safari and Firefox                                               | Not tested |
| Security              | Sign-up closed and password length on the hosted project         | Not tested |
| Security              | Security test by an outside person                               | Not tested |
| Security              | Load test on the hosted address                                  | Not tested |

## Your 22 questions

"Tested" means on this computer with the practice shop. The records are from the recorded walk of December 25, 2026 and from the tests.

| #   | Requirement                                   | Implemented | Tested                    | Actual result                                                                     | Evidence                                                                                                  | Remaining gap                                               |
| --- | --------------------------------------------- | ----------- | ------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | Can I log in as administrator?                | Yes         | **PASSED**                | Signed in, and visitors are sent to sign-in                                       | "signed-out visitors land on sign-in", [picture](img/01-dashboard.png)                                    | Real sign-in service: NOT TESTED                            |
| 2   | Can I create a product?                       | Yes         | **PASSED**                | Emerald Green Silk Saree, in eight steps                                          | "a finished product is published"                                                                         | None                                                        |
| 3   | Can I add categories and variants?            | Yes         | **PASSED**                | Two sizes or colors with their own code, price and stock                          | "a choice can be added and moved", "color, size, price and stock must be true of one variant"             | None                                                        |
| 4   | Can I upload images?                          | Yes         | **PASSED**                | Photos stored, resized, shown to customers                                        | "photo stored and listed", "every failed upload is named"                                                 | Real file storage: NOT TESTED. Your real photos are missing |
| 5   | Can I manage inventory?                       | Yes         | **PASSED**                | Every change is a line in the stock history                                       | "the balance always equals the ledger"                                                                    | None                                                        |
| 6   | Can I calculate and update prices?            | Yes         | **PASSED**                | $6.50 landed cost, $19.99 price, fees and shipping taken off                      | "matches the worked example", "a double click sets the price once"                                        | None                                                        |
| 7   | Can I publish to my website?                  | Yes         | **PASSED**                | Seen at once in category and search                                               | "Emerald Silk Saree goes from draft to the website …"                                                     | Public address: BLOCKED                                     |
| 8   | Can customers browse without login?           | Yes         | **PASSED**                | Everything opens without an account                                               | "every link of the home page opens", [picture](../commerce/img/06-site-home.png)                          | None                                                        |
| 9   | Can they filter and search?                   | Yes         | **PASSED**                | Filters show their number, and it is right                                        | [Filter report](filter-validation.md), [picture](img/03-search.png)                                       | None                                                        |
| 10  | Can they open a page to buy?                  | Yes         | **PASSED**                | Photos, price, choices, stock                                                     | [Picture](../commerce/img/08-site-product.png)                                                            | None                                                        |
| 11  | Can they select variants?                     | Yes         | **PASSED**                | Price and stock follow the choice                                                 | "a guest pays and gets an order number"                                                                   | None                                                        |
| 12  | Can they add to the cart?                     | Yes         | **PASSED**                | The cart stays after a reload                                                     | "the cart survives a reload"                                                                              | None                                                        |
| 13  | Can they check out as guests?                 | Yes         | **PASSED**                | Email and address, no account                                                     | [Picture](../commerce/img/09-site-checkout.png)                                                           | Shopify's own page: BLOCKED                                 |
| 14  | Does a sandbox payment work?                  | Partly      | **BLOCKED**               | The app's own practice payment works: $159.98 and $5.99 shipping                  | SO-00049. This is a pretended payment. It says nothing about live payment                                 | Test payment in a Shopify development store                 |
| 15  | Does a purchase make an order in the backend? | Yes         | **PASSED**                | SO-00049, once, also when the message comes twice                                 | "a practice message counts once …", "20 copies of a new order at once make one order and one reservation" | From a real Shopify message: BLOCKED                        |
| 16  | Does it appear in Admin, Orders?              | Yes         | **PASSED**                | SO-00049 on top of the list, status paid                                          | "the order is in Admin", [picture](img/02-order-arrives.png)                                              | None                                                        |
| 17  | Is available stock right?                     | Yes         | **PASSED**                | 10 less 2 is 8. The shelf goes down once, at dispatch                             | Test P                                                                                                    | The same number in a real Shopify store: BLOCKED            |
| 18  | Can I pick, pack and ship?                    | Yes         | **PASSED**                | One button after the other, up to Delivered                                       | "the customer sees the tracking number", "the customer sees it delivered"                                 | Buying a real label: BLOCKED. A typed number works          |
| 19  | Can the customer track it securely?           | Yes         | **PASSED**                | Only with the private link. Number and email alone show nothing                   | "a guest opens an order only by its private link", "looking for an order gives nothing away"              | The email with the link: BLOCKED                            |
| 20  | Can I process returns and refunds?            | Yes         | **PASSED**                | Goods back on the shelf after inspection, money back once                         | "a guest returns part of a delivered order …"                                                             | Refund in a real store: BLOCKED                             |
| 21  | Does the app say what to do next?             | Yes         | **PASSED**                | On the dashboard and on every record                                              | "every record says what is next, and it leads somewhere", test J                                          | None                                                        |
| 22  | Is Druthion One documented as a future step?  | Documented  | **PARTIALLY IMPLEMENTED** | The API with keys exists. Signing in through Druthion One is described, not built | [Gap analysis](gap-analysis.md), [CONNECTING.md](../CONNECTING.md)                                        | Building it, when you want it                               |

## What opens the shop, in order

| #   | What                                                                                                                                                                           | Who                 | Opens                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- | --------------------------------- |
| 1   | Done on December 25, 2026: the five database files are on the hosted database                                                                                                  | You said yes        | Everything on the hosted database |
| 2   | Done on December 25, 2026: both apps are online at https://alankara-app.vercel.app. Vercel's free plan is for non-commercial use, so selling needs a paid plan or another host | You, before selling | A shop that may sell              |
| 3   | Sign-up off and passwords of 10 letters in the Supabase settings                                                                                                               | You                 | Real sign-in                      |
| 4   | A Shopify development store with the app from [SHOPIFY.md](../SHOPIFY.md) and the Headless channel                                                                             | You. It is free     | Payment, orders, refunds, stock   |
| 5   | The Shopify checks: product and price in step, redirect, shipping and tax, test payment, one order from one message, stock held, cancel and refund, tracking                   | Me, with your store | The decision to open              |
| 6   | Resend for email                                                                                                                                                               | You                 | Invitations and customer emails   |
| 7   | Real photos, and your shipping, return, privacy and terms text with the days for a return                                                                                      | You                 | The website's content             |
| 8   | Your key for the assistant, if you want free questions                                                                                                                         | You                 | Assistant                         |
| 9   | The Druthion Books contract, and an accountant who checks one full month                                                                                                       | You                 | Books                             |
| 10  | A paid Shopify plan                                                                                                                                                            | You                 | Real payments                     |

## Database changes and the way back

The five new files were applied to the hosted database on December 25, 2026, with your yes. From now on they are never edited; a change needs a new file.

- What was applied is letter for letter the file in this repository, for all five.
- Every row you had is still there with the same values, compared table by table with the copy made before.
- All 96 tables have their access rules. A visitor can read and write none of them, and a signed-in browser can write none. The website's reader sees only the published part.
- `is_demo` is off, so sample data and practice payments cannot get in.

**The copy made before** is in the same database, in the closed area `backup_20261225`. It helps when records are damaged, not when the whole project is lost. It does not hold sign-ins, which the files did not touch. Take a full `pg_dump` before real orders arrive.

| File                                     | Adds                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `20261225000100_catalog_and_website.sql` | Categories, fields, collections, photos, drafts, versions, website content |
| `20261225000200_checkout.sql`            | Checkouts, payments, private order links                                   |
| `20261225000300_buying.sql`              | Quick purchase, payment schedule, disputes, packages, use of credits       |
| `20261225000400_assistant.sql`           | Conversations and what was done in them                                    |
| `20261225000500_demo.sql`                | Sample data and readiness results                                          |

They add tables and columns. They delete no table, no column and no record of yours. Your old category names become category records.

This was tried on December 25, 2026 on two databases that the app of today had filled with suppliers, orders, bills, stock and refunds. After the five files, all 65 old tables held the same rows with the same values. Then the app of today ran on the new database, and its 75 database tests passed. So going back to it is possible.

**If something is wrong afterwards:** go back to the earlier version of the apps. It works with the new tables. Repair the database with a new file. Restore the backup only when records are damaged, because it also removes what was entered since.
**Sample data** never enters the real database: the app refuses it there.

## Recommendation

**NOT READY** for customers. Next step: the development store. It is free, and it turns 12 of the 21 blocked checks into real answers.
