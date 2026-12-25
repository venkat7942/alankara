# Business scenarios

All fifteen were played on December 25, 2026 with **Reports, Business readiness, Run business simulation**, in a practice shop with sample records. 15 of 15 passed. No email, payment or label left the computer.

The simulation uses the same services as the buttons, so it proves what the server does. The screens themselves are proven by the browser tests in [test results](test-results.md). Shopify and Druthion Books take no part in it.

Do it yourself: press the button and wait about ten seconds. Every result keeps links to its records until you remove the sample data. The same run is repeated by `apps/api/tests/integration/readiness.test.ts` whenever the tests run.

| #   | Scenario                                 | Results as expected | Outcome |
| --- | ---------------------------------------- | ------------------- | ------- |
| 1   | Direct shop purchase in India            | 9 of 9              | Passed  |
| 2   | Supplier proposal to purchase order      | 9 of 9              | Passed  |
| 3   | The same product from three suppliers    | 6 of 6              | Passed  |
| 4   | Partial delivery and damaged goods       | 7 of 7              | Passed  |
| 5   | A new saree on the website               | 7 of 7              | Passed  |
| 6   | A customer buys four things              | 8 of 8              | Passed  |
| 7   | Daily order fulfillment                  | 9 of 9              | Passed  |
| 8   | A customer cancels before dispatch       | 7 of 7              | Passed  |
| 9   | A customer returns a product             | 8 of 8              | Passed  |
| 10  | Low stock and buying more                | 7 of 7              | Passed  |
| 11  | Two customers want the last one          | 5 of 5              | Passed  |
| 12  | Changing a product after it is published | 7 of 7              | Passed  |
| 13  | Payment in three parts with a credit     | 6 of 6              | Passed  |
| 14  | Filters and search on the website        | 10 of 10            | Passed  |
| 15  | End of the day: everything adds up       | 18 of 18            | Passed  |

## 1. Direct shop purchase in India

- **Who:** Owner, in the shop
- **Before:** A warehouse with a shelf, and an INR rate.
- **Way it goes:** Purchase to shipment to count to landed cost to price to website.
- **What you are asked to do:** The shipment asks for its next step until everything is counted.
- **Stock:** 40 units are added when they are counted, none before.
- **Money:** INR 8,000 is written down as already paid. $80 of freight is shared over 40 units.

| Screen                          | Button                                  | Input                                                             |
| ------------------------------- | --------------------------------------- | ----------------------------------------------------------------- |
| Suppliers                       | Add a supplier                          | Name and place. No invitation is sent.                            |
| Purchase orders, Quick purchase | Save the purchase                       | Shop invoice, 20 products of 2 units, INR 200 each, paid in cash. |
| Inbound shipment                | Upload, Mark dispatched, Mark delivered | Freight paper, carrier and tracking number.                       |
| Inbound shipment                | Count the goods                         | 40 accepted.                                                      |
| Inbound shipment                | Add a cost, Finalize landed cost        | Freight of $80.                                                   |
| Product, Prices                 | Save, then Approve and publish          | A price for 2 of the 20 products.                                 |

| Checked                                 | Expected  | Found     | Result |
| --------------------------------------- | --------- | --------- | ------ |
| The supplier was not invited            | 0         | 0         | Passed |
| Products added from the invoice         | 20        | 20        | Passed |
| Payment written down                    | INR 8,000 | INR 8,000 | Passed |
| Freight papers on the shipment          | 2         | 2         | Passed |
| Stock before the count                  | 0         | 0         | Passed |
| Units on the shelf                      | 40        | 40        | Passed |
| Landed cost in dollars                  | $172.00   | $172.00   | Passed |
| On the website: Sample shop find 1 bde4 | ok        | ok        | Passed |
| On the website: Sample shop find 2 bde4 | ok        | ok        | Passed |

Records of that run: Sample Laad Bazaar shop, SHP-00009, Sample shop find 1 bde4, Sample shop find 2 bde4.

## 2. Supplier proposal to purchase order

- **Who:** Supplier, then procurement, then finance
- **Before:** Three suppliers who can sign in.
- **Way it goes:** Proposal, choice, quote, order, advance, bill, shipment, count, balance.
- **What you are asked to do:** The order asks for the advance once it is accepted.
- **Stock:** 100 units after the count.
- **Money:** INR 40,000 in advance and INR 60,000 as the balance. Nothing is left to pay.

| Screen                          | Button                           | Input                                                              |
| ------------------------------- | -------------------------------- | ------------------------------------------------------------------ |
| Supplier portal, Products       | Send for review                  | 15 proposals from three suppliers.                                 |
| Supplier proposals              | Approve                          | 10 are chosen, 5 are refused.                                      |
| Quotes                          | Choose this quote                | Rates of INR 400, 380 and 420, lead times of 20, 30 and 10 days.   |
| Purchase order                  | Approve, Send                    | 10 products, 40% before the work, 60% after the goods are checked. |
| Supplier portal, Purchase order | Accept                           |                                                                    |
| Purchase order                  | Record a payment, Enter the bill | The advance, then the bill.                                        |
| Inbound shipment                | Count the goods                  | Everything in good order.                                          |
| Bill                            | Approve, Record a payment        | The balance.                                                       |

| Checked                        | Expected                                                   | Found                                                      | Result |
| ------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------- | ------ |
| Proposals sent                 | 15                                                         | 15                                                         | Passed |
| Products chosen                | 10                                                         | 10                                                         | Passed |
| Quotes side by side            | INR 380 in 30 days; INR 400 in 20 days; INR 420 in 10 days | INR 380 in 30 days; INR 400 in 20 days; INR 420 in 10 days | Passed |
| Payment milestones             | INR 40,000 and INR 60,000                                  | INR 40,000 and INR 60,000                                  | Passed |
| The order asks for the advance | yes                                                        | yes                                                        | Passed |
| Units on the shelf             | 100                                                        | 100                                                        | Passed |
| Bill, order and goods agree    | matched                                                    | matched                                                    | Passed |
| Balance after the advance      | INR 60,000                                                 | INR 60,000                                                 | Passed |
| Bill at the end                | paid                                                       | paid                                                       | Passed |

Records of that run: PO-00016.

## 3. The same product from three suppliers

- **Who:** Procurement
- **Before:** One product and three suppliers.
- **Way it goes:** Three orders, three shipments, one product.
- **What you are asked to do:** None left at the end.
- **Stock:** 100 units in three lots, each with its own cost.
- **Money:** INR 52,500 in all, INR 525 on average. Freight of $100 is added after that.

| Screen             | Button                           | Input                                |
| ------------------ | -------------------------------- | ------------------------------------ |
| New purchase order | Save, Approve, Send              | 60 units at INR 500 from supplier A. |
| New purchase order | Save, Approve, Send              | 30 units at INR 550 from supplier B. |
| New purchase order | Save, Approve, Send              | 10 units at INR 600 from supplier C. |
| Inbound shipment   | Add a cost, Finalize landed cost | Freight of $60, $30 and $10.         |

| Checked                  | Expected   | Found      | Result |
| ------------------------ | ---------- | ---------- | ------ |
| Total quantity           | 100        | 100        | Passed |
| Total purchase cost      | INR 52,500 | INR 52,500 | Passed |
| Average purchase cost    | INR 525    | INR 525    | Passed |
| Lots with their own cost | 3          | 3          | Passed |
| Landed cost with freight | $703.75    | $703.75    | Passed |
| Freight inside it        | $100.00    | $100.00    | Passed |

Records of that run: Sample split saree, PO-00017, PO-00018, PO-00019.

## 4. Partial delivery and damaged goods

- **Who:** Warehouse, then procurement
- **Before:** An order of 100 units is on its way.
- **Way it goes:** The shipment is inspected. The order asks for a dispute.
- **What you are asked to do:** A dispute is asked for the 5 units that are not in order.
- **Stock:** 95 units can be sold. The 3 damaged ones never become stock.
- **Money:** Nothing is refused or credited until the dispute is answered.

| Screen                   | Button          | Input                                  |
| ------------------------ | --------------- | -------------------------------------- |
| Inbound shipment         | Count the goods | 95 accepted, 3 damaged, 2 missing.     |
| Purchase order, Disputes | Open a dispute  | 3 damaged units, then 2 missing units. |

| Checked                         | Expected                                                                     | Found                                                                        | Result |
| ------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ |
| Units that arrived              | 98                                                                           | 98                                                                           | Passed |
| Units that can be sold          | 95                                                                           | 95                                                                           | Passed |
| Damaged units kept out of stock | 3                                                                            | 3                                                                            | Passed |
| Units still missing             | 2                                                                            | 2                                                                            | Passed |
| The order asks for a dispute    | 5 units came damaged, rejected or missing, and nobody told the supplier yet. | 5 units came damaged, rejected or missing, and nobody told the supplier yet. | Passed |
| Disputes open                   | 2 and 3                                                                      | 2 and 3                                                                      | Passed |
| What the order asks for then    | Settle                                                                       | Settle                                                                       | Passed |

Records of that run: PO-00020.

## 5. A new saree on the website

- **Who:** Owner, then a customer who is not signed in
- **Before:** The saree category and its choices.
- **Way it goes:** Draft, checklist, published.
- **What you are asked to do:** The checklist is empty before it can be published.
- **Stock:** 12 units, 4 of each color.
- **Money:** No sale yet.

| Screen                    | Button              | Input                                 |
| ------------------------- | ------------------- | ------------------------------------- |
| New product               | Save draft          | Silk saree in green, blue and maroon. |
| Product, Photos           | Upload              | A picture for each color.             |
| Product, Prices and stock | Save                | $89.99 and 4 of each color.           |
| Product, Review           | Approve and publish |                                       |
| Website, Product page     | Add to cart         | Blue.                                 |

| Checked                                     | Expected               | Found                  | Result |
| ------------------------------------------- | ---------------------- | ---------------------- | ------ |
| Name on the page                            | Aarohi silk saree bde4 | Aarohi silk saree bde4 | Passed |
| Colors to choose                            | Blue, Green, Maroon    | Blue, Green, Maroon    | Passed |
| Pictures                                    | 3                      | 3                      | Passed |
| Every color can be bought                   | ok, ok, ok             | ok, ok, ok             | Passed |
| Found in the list of sarees                 | yes                    | yes                    | Passed |
| Found with the filters color and collection | yes                    | yes                    | Passed |
| Blue in the cart                            | $89.99                 | $89.99                 | Passed |

Records of that run: Sample Aarohi silk saree bde4, Its page on the website.

## 6. A customer buys four things

- **Who:** Customer who is not signed in
- **Before:** A silk saree at $79.99, jhumkas at $14.99 and a potli bag at $22.99.
- **Way it goes:** Cart, checkout, payment, order.
- **What you are asked to do:** The order waits to be picked.
- **Stock:** 4 units are held and leave the shelf only when they are shipped.
- **Money:** Subtotal of $132.96. The payment is simulated.

| Screen            | Button         | Input                                          |
| ----------------- | -------------- | ---------------------------------------------- |
| Website, Cart     | Go to payment  | 1 saree, 2 jhumkas, 1 potli bag.               |
| Practice checkout | Pay            | Name, address and email address. No real card. |
| Orders            | Open the order |                                                |

| Checked                                                              | Expected                | Found                   | Result |
| -------------------------------------------------------------------- | ----------------------- | ----------------------- | ------ |
| Subtotal                                                             | $132.96                 | $132.96                 | Passed |
| Subtotal on the order                                                | $132.96                 | $132.96                 | Passed |
| Order                                                                | payment_confirmed, paid | payment_confirmed, paid | Passed |
| Jhumkas held for the order                                           | 2                       | 2                       | Passed |
| Jhumkas still on the shelf                                           | 5                       | 5                       | Passed |
| Next step on the order                                               | Start picking           | Start picking           | Passed |
| The customer can follow the order                                    | yes                     | yes                     | Passed |
| A confirmation was written, and not sent because this is sample data | 0                       | 0                       | Passed |

Records of that run: SO-00041.

## 7. Daily order fulfillment

- **Who:** Warehouse
- **Before:** A paid order of 2 units.
- **Way it goes:** Paid, picking, packing, ready to ship, shipped, delivered.
- **What you are asked to do:** Each step offers the next one.
- **Stock:** 2 units leave when the parcel is shipped.
- **Money:** The cost of the 2 units is written down when they are shipped.

| Screen                | Button               | Input                                          |
| --------------------- | -------------------- | ---------------------------------------------- |
| Orders, Needs picking | Start picking        |                                                |
| Order                 | Everything is picked |                                                |
| Order, Parcels        | Pack                 | 2 units, then the parcel's weight.             |
| Order, Parcels        | Mark shipped         | Carrier and tracking number of a sample label. |
| Order, Parcels        | Mark delivered       |                                                |

| Checked                           | Expected                                                               | Found                                                                  | Result |
| --------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------ |
| Where to pick it                  | yes                                                                    | yes                                                                    | Passed |
| Shelf before it is shipped        | 6                                                                      | 6                                                                      | Passed |
| Order after shipping              | shipped                                                                | shipped                                                                | Passed |
| A next step was offered each time | yes                                                                    | yes                                                                    | Passed |
| Order at the end                  | delivered                                                              | delivered                                                              | Passed |
| Steps in its history              | payment_confirmed, picking, packing, ready_to_ship, shipped, delivered | payment_confirmed, picking, packing, ready_to_ship, shipped, delivered | Passed |
| Shelf at the end                  | on hand 4, reserved 0, free 4                                          | on hand 4, reserved 0, free 4                                          | Passed |
| Stock history                     | -2                                                                     | -2                                                                     | Passed |
| Cost of the goods                 | $28.76                                                                 | $28.76                                                                 | Passed |

Records of that run: SO-00042.

## 8. A customer cancels before dispatch

- **Who:** Customer, then sales
- **Before:** A paid order that is not packed.
- **Way it goes:** Paid, cancelled.
- **What you are asked to do:** The order no longer waits to be picked.
- **Stock:** The unit that was held can be sold again.
- **Money:** All of the money is refunded, in the practice payment only.

| Screen | Button           | Input                  |
| ------ | ---------------- | ---------------------- |
| Order  | Cancel the order | Reason: ordered twice. |

| Checked                                  | Expected                      | Found                         | Result |
| ---------------------------------------- | ----------------------------- | ----------------------------- | ------ |
| Held before                              | 1                             | 1                             | Passed |
| Someone from the warehouse cannot cancel | yes                           | yes                           | Passed |
| Order                                    | cancelled, refunded           | cancelled, refunded           | Passed |
| Shelf                                    | on hand 4, reserved 0, free 4 | on hand 4, reserved 0, free 4 | Passed |
| Refunded                                 | $55.98                        | $55.98                        | Passed |
| Written down for Books                   | $55.98                        | $55.98                        | Passed |
| Who cancelled is in the history          | yes                           | yes                           | Passed |

Records of that run: SO-00043.

## 9. A customer returns a product

- **Who:** Customer, then warehouse, then finance
- **Before:** Two delivered orders.
- **Way it goes:** Requested, approved, received, inspected, refunded.
- **What you are asked to do:** The order asks for each step of the return.
- **Stock:** The good unit goes back on the shelf. The damaged one does not.
- **Money:** $49.99 is refunded for each, in the practice payment only.

| Screen         | Button                 | Input                                  |
| -------------- | ---------------------- | -------------------------------------- |
| Order, Returns | Open a return          | Reason and units.                      |
| Order, Returns | Approve, Mark received |                                        |
| Order, Returns | Inspect                | One can be sold again, one is damaged. |
| Order, Refunds | Refund                 | The price of the product.              |

| Checked                              | Expected                             | Found                                | Result |
| ------------------------------------ | ------------------------------------ | ------------------------------------ | ------ |
| Good unit: return                    | refunded, Sample: color is different | refunded, Sample: color is different | Passed |
| Good unit: put back on the shelf     | 1                                    | 1                                    | Passed |
| Good unit: refunded                  | $49.99                               | $49.99                               | Passed |
| Good unit: written down for Books    | $49.99                               | $49.99                               | Passed |
| Damaged unit: return                 | refunded, Sample: arrived torn       | refunded, Sample: arrived torn       | Passed |
| Damaged unit: put back on the shelf  | 0                                    | 0                                    | Passed |
| Damaged unit: refunded               | $49.99                               | $49.99                               | Passed |
| Damaged unit: written down for Books | $49.99                               | $49.99                               | Passed |

Records of that run: SO-00044, SO-00045.

## 10. Low stock and buying more

- **Who:** Warehouse, then procurement
- **Before:** A product with 8 units, a reorder level of 5 and a usual supplier.
- **Way it goes:** Low stock, order, count, enough again.
- **What you are asked to do:** The product is in the list of low stock until more arrives.
- **Stock:** 8, then 3, then 18.
- **Money:** An order at the usual supplier's price.

| Screen              | Button              | Input                                           |
| ------------------- | ------------------- | ----------------------------------------------- |
| Stock               | Adjust              | 5 units fewer.                                  |
| Products, Low stock | Open                |                                                 |
| New purchase order  | Save, Approve, Send | The suggested quantity from the usual supplier. |

| Checked                          | Expected                             | Found                                | Result |
| -------------------------------- | ------------------------------------ | ------------------------------------ | ------ |
| In the low stock list before     | 0                                    | 0                                    | Passed |
| Units left                       | 3                                    | 3                                    | Passed |
| In the low stock list now        | 1                                    | 1                                    | Passed |
| Suggested quantity               | 15                                   | 15                                   | Passed |
| Usual supplier                   | 11fd1083-a7e5-47e4-a7cb-6386fb55c3d9 | 11fd1083-a7e5-47e4-a7cb-6386fb55c3d9 | Passed |
| Units after the new goods        | 18                                   | 18                                   | Passed |
| In the low stock list at the end | 0                                    | 0                                    | Passed |

Records of that run: Sample Running low saree, PO-00021.

## 11. Two customers want the last one

- **Who:** Two customers at the same moment
- **Before:** One unit left. Both have it in the cart and are on the payment page.
- **Way it goes:** One order. The other customer is told before anything is charged.
- **What you are asked to do:** One order to pick.
- **Stock:** 0 can be sold, never fewer.
- **Money:** One payment.

| Screen            | Button | Input                           |
| ----------------- | ------ | ------------------------------- |
| Practice checkout | Pay    | Both press it at the same time. |

| Checked                                    | Expected                                     | Found                                        | Result |
| ------------------------------------------ | -------------------------------------------- | -------------------------------------------- | ------ |
| Payments that went through                 | 1                                            | 1                                            | Passed |
| What the other customer reads              | Last saree is sold out. Nothing was charged. | Last saree is sold out. Nothing was charged. | Passed |
| Orders                                     | 1                                            | 1                                            | Passed |
| Shelf                                      | on hand 1, reserved 1, free 0                | on hand 1, reserved 1, free 0                | Passed |
| Pressing Pay again makes no second payment | 1                                            | 1                                            | Passed |

Records of that run: The order.

## 12. Changing a product after it is published

- **Who:** Owner
- **Before:** A published product with one paid order.
- **Way it goes:** Published, changed, published again.
- **What you are asked to do:** The product is in the list of unpublished changes in between.
- **Stock:** No change.
- **Money:** The old order keeps $49.99.

| Screen          | Button              | Input                                                 |
| --------------- | ------------------- | ----------------------------------------------------- |
| Product         | Save draft          | New price of $59.99, new description and new picture. |
| Product, Review | Approve and publish |                                                       |

| Checked                                 | Expected                                                                                                                      | Found                                                                                                                         | Result |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------ |
| Customers still see the old description | Changing saree bde4 in silk. Suits festival. This is a sample product with a drawing in place of a photo. It is not for sale. | Changing saree bde4 in silk. Suits festival. This is a sample product with a drawing in place of a photo. It is not for sale. | Passed |
| New price on the website                | $59.99                                                                                                                        | $59.99                                                                                                                        | Passed |
| New description on the website          | A new sample description.                                                                                                     | A new sample description.                                                                                                     | Passed |
| New picture on the website              | New drawing                                                                                                                   | New drawing                                                                                                                   | Passed |
| Price on the old order                  | $49.99                                                                                                                        | $49.99                                                                                                                        | Passed |
| Earlier prices are kept                 | $49.99, $59.99                                                                                                                | $49.99, $59.99                                                                                                                | Passed |
| Versions kept                           | 2                                                                                                                             | 2                                                                                                                             | Passed |

Records of that run: Sample Changing saree.

## 13. Payment in three parts with a credit

- **Who:** Finance
- **Before:** An order of INR 100,000: 50% when accepted, 25% when shipped, 25% after the goods are checked.
- **Way it goes:** Advance, dispatch, count, credit, balance.
- **What you are asked to do:** The bill waits until the difference is settled.
- **Stock:** 90 units.
- **Money:** INR 75,000 paid, INR 90,000 to pay in all, INR 15,000 left.

| Screen                   | Button                               | Input                        |
| ------------------------ | ------------------------------------ | ---------------------------- |
| Purchase order, Payments | Record a payment                     | INR 50,000, then INR 25,000. |
| Inbound shipment         | Count the goods                      | 90 accepted, 10 rejected.    |
| Bill                     | Ask for a credit, Approve the credit | INR 10,000.                  |
| Bill                     | Approve                              |                              |

| Checked                           | Expected                           | Found                              | Result |
| --------------------------------- | ---------------------------------- | ---------------------------------- | ------ |
| Order total                       | INR 100,000                        | INR 100,000                        | Passed |
| Milestones                        | INR 50,000, INR 25,000, INR 25,000 | INR 50,000, INR 25,000, INR 25,000 | Passed |
| The bill waits for the difference | on_hold                            | on_hold                            | Passed |
| Paid before                       | INR 75,000                         | INR 75,000                         | Passed |
| To pay after the credit           | INR 90,000                         | INR 90,000                         | Passed |
| Left to pay                       | INR 15,000                         | INR 15,000                         | Passed |

Records of that run: PO-00022, BILL-00015.

## 14. Filters and search on the website

- **Who:** Customer who is not signed in
- **Before:** Nine published products whose price, color, size and stock are known.
- **Way it goes:** None.
- **What you are asked to do:** None.
- **Stock:** No change.
- **Money:** None.

| Screen        | Button          | Input                                                 |
| ------------- | --------------- | ----------------------------------------------------- |
| Website, Shop | Filters, Search | Ten questions, each compared with the known products. |

| Checked                      | Expected                                                       | Found                                                          | Result |
| ---------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- | ------ |
| Sarees below $80             | Green saree, Plain saree                                       | Green saree, Plain saree                                       | Passed |
| Jewellery below $25          | Small studs                                                    | Small studs                                                    | Passed |
| Green and in stock           | Cotton kurti, Green saree, Kundan necklace                     | Cotton kurti, Green saree, Kundan necklace                     | Passed |
| Clothing in size M           | Cotton kurti                                                   | Cotton kurti                                                   | Passed |
| Festive collection           | Cotton kurti, Green saree, Kundan necklace                     | Cotton kurti, Green saree, Kundan necklace                     | Passed |
| On sale                      | Plain saree                                                    | Plain saree                                                    | Passed |
| Accessories in stock         | Potli                                                          | Potli                                                          | Passed |
| From $20 to $50              | Cotton kurti, Plain saree, Potli, Rayon kurti, Sold out clutch | Cotton kurti, Plain saree, Potli, Rayon kurti, Sold out clutch | Passed |
| Green, festive and below $60 | Cotton kurti, Kundan necklace                                  | Cotton kurti, Kundan necklace                                  | Passed |
| Search for S14E-bde4         | Kundan necklace                                                | Kundan necklace                                                | Passed |

Records of that run: none.

## 15. End of the day: everything adds up

- **Who:** Finance
- **Before:** Everything in this database so far.
- **Way it goes:** None.
- **What you are asked to do:** None.
- **Stock:** Closing stock equals every movement added up.
- **Money:** Every total for Books equals the total of the records behind it.

| Screen                      | Button        | Input                                                |
| --------------------------- | ------------- | ---------------------------------------------------- |
| Reports, Business readiness | Check finance | Each total is worked out from two different records. |

| Checked                                                                                                                                   | Expected     | Found        | Result |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------ | ------ |
| Total purchases, in each order's own currency: purchase order totals and their lines and tax                                              | 1,298,400.00 | 1,298,400.00 | Passed |
| Supplier payments: payments recorded and events for Books                                                                                 | $5,035.68    | $5,035.68    | Passed |
| Outstanding supplier bills, in each bill's own currency: bills less paid and credited and bills less each payment and credit used on them | 38,975.00    | 38,975.00    | Passed |
| Goods received in good order: counts at the door and purchase order lines                                                                 | 641          | 641          | Passed |
| Inventory added by those counts: stock history and counts at the door                                                                     | 641          | 641          | Passed |
| Paid orders received: orders with an invoice and sales events for Books                                                                   | 47           | 47           | Passed |
| Customer payments: paid on orders and events for Books                                                                                    | $4,039.55    | $4,039.55    | Passed |
| Units shipped: parcels sent and stock history                                                                                             | 69           | 69           | Passed |
| Units put back on the shelf from returns: returns inspected and stock history                                                             | 3            | 3            | Passed |
| Refunds: refunded on orders and completed refunds                                                                                         | $350.87      | $350.87      | Passed |
| Closing inventory: stock on hand and every stock movement added up                                                                        | 1570         | 1570         | Passed |
| Closing inventory by shelf: stock on hand and units on each shelf                                                                         | 1570         | 1570         | Passed |
| Units held for orders: held in stock and reservations                                                                                     | 23           | 23           | Passed |
| Gross sales with shipping and tax: order totals and sales events for Books                                                                | $4,039.55    | $4,039.55    | Passed |
| Cost of the goods shipped: cost of each lot used and events for Books                                                                     | $826.36      | $826.36      | Passed |
| Gross profit: the dashboard and the report by product                                                                                     | agree        | agree        | Passed |
| Failed messages to other systems                                                                                                          | 0            | 0            | Passed |
| Financial events that are neither sent nor waiting                                                                                        | 0            | 0            | Passed |

Records of that run: none.
