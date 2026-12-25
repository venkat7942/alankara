# From Admin to the website and back

The main promise: a product you create in Admin appears on your website, a customer buys it, the order appears in Admin, and the next button leads you to the delivery.

## The way of one product

| Step                                   | Where                                | What happens                                                                                                |
| -------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 1. Create                              | Inventory, Catalog, **Add product**  | A draft. Customers cannot find it, open it or buy it                                                        |
| 2. Fill eight steps                    | Category to Review                   | Everything is saved as you type. Every step can be opened again                                             |
| 3. Check                               | Review                               | Each missing item has **Fix now**, which puts the cursor in the field. **Preview** shows the page           |
| 4. **Approve & Publish**               | Review                               | The history keeps approval and publication as two events. A copy is written for the website                 |
| 5. Customer finds it                   | Website: category, search, filters   | At once. The website reads only the published copy, which has no cost, supplier or note                     |
| 6. Customer pays                       | Cart, checkout                       | Prices and stock are checked again on the server. The order is made only from the provider's signed message |
| 7. Order arrives                       | Orders                               | Units are held at once. Free stock goes down, the shelf does not                                            |
| 8. Pick, pack, ship                    | The one button under **What's next** | The shelf goes down once, when the parcel leaves. The customer sees the tracking number on a private page   |
| 9. **Mark delivered**, **Close order** | The same button                      | The customer's page says "Your order was delivered"                                                         |

![The order in Admin](img/02-order-arrives.png)

![The customer's phone: delivered, the shop, the first page](img/04-phone.png)

## Proof

A recorded walk on December 25, 2026 in the practice shop: a guest bought 2 of "Emerald Green Silk Saree" at $79.99. Products came to $159.98, with $5.99 shipping the total was $165.97. Order **SO-00049** appeared in Admin. The number for sale went from 11 to 9 when the order arrived and was still 9 after dispatch and delivery.

The same way with exactly 10 units is repeated by the browser test: 10 less 2 leaves 8 for sale with 10 still on the shelf, and dispatch takes 2 from the shelf once, even with a double click on the button.

## The 25 points of your prompt

| Points                                                              | Result | Proven by                                                                             |
| ------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------- |
| 1 to 3. Create, draft, invisible to customers                       | Passed | Browser: "R: a draft is not found, not accepted in a cart and not sold"               |
| 4 to 9. Photos, variants, category, collection, price, stock        | Passed | Browser: product steps. Collection: "rule collections fill themselves" and scenario 5 |
| 10 to 12. Preview, approve, publish                                 | Passed | Browser: "a finished product is published"                                            |
| 13 to 16. On the storefront, in its category, in search, in filters | Passed | "Emerald Silk Saree goes from draft to the website", scenario 5                       |
| 17 to 20. Change text, price and photos, and see it on the website  | Passed | "a later change is named and not public yet", scenario 12                             |
| 21, 22. Sold out, and what a customer can do then                   | Passed | "safety stock is not for sale, and sold out follows the setting"                      |
| 23, 24. Unpublish, gone from the website                            | Passed | "unpublishing takes the page and the public photos away"                              |
| 25. Archive, old orders stay                                        | Passed | "an archived product keeps its orders and leaves the website"                         |

## With Shopify

The website stays yours, and Shopify takes the payment. A product then also needs to be in step with Shopify before it can be bought. Shopify has its own status beside the website's: Not connected, Pending, Successful, Failed, Retrying or Conflict, with **Try again** in Shopify, Messages.

**Blocked:** none of this has met a real Shopify store. It was tested against our own test server and against Shopify's published schema.

## Going back

Every published version is kept. On the product, **Restore to draft** beside an earlier version puts it there, and you publish it when you are ready.
