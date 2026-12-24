# Definition of done, on real accounts

The same 28 steps already pass by themselves on a local database with simulated providers (`tests/integration/scenario.test.ts`). This list is for running them by hand on the live address with real Supabase, a Shopify **development** store and Books. Write the date in the box when a step passes.

Use exactly these numbers and the expected results can be checked to the cent.

| Setting                             | Value                                               |
| ----------------------------------- | --------------------------------------------------- |
| INR rate, dated 1 January 2026      | 0.012 dollars                                       |
| Second INR rate, dated 1 March 2026 | 0.0121 dollars. **Add it only just before step 24** |
| Tolerances, target margin           | As installed                                        |
| Order                               | 100 dolls, SKU `KON-DOLL`, 350 INR each             |
| Shopify shipping price              | 5.00 dollars                                        |

## Suppliers and products

- [ ] **1. Invite.** Suppliers, Invite a supplier. Expected: status invited, and the email arrives. Without Resend, the link is shown to copy.
- [ ] **2. Register.** Open the link on a phone, choose a password, sign in, add 10 products with a photo each. Expected: the link does not work a second time. The supplier cannot open `/admin`.
- [ ] **3. Submit.** Each product has a price, minimum order and weight, then Send to Alankara. Expected: 10 proposals waiting in admin.
- [ ] **4. Approve.** Approve five and give each a SKU, one of them `KON-DOLL`. Expected: five products, five proposals still waiting.

## Purchase order

- [ ] **5. Order.** New purchase order, 100 `KON-DOLL` at 350 INR. Approve, then send. Expected: total 35,000 INR, 420.00 dollars. The supplier sees nothing until it is sent.
- [ ] **6. Accept.** The supplier accepts. Expected: status accepted, supplier active, PDF opens.
- [ ] **7. Progress.** The supplier adds progress of 60 percent, then Ready to ship. Expected: both sides see it.
- [ ] **8. Invoice.** The supplier sends an invoice for 100 units with a PDF. Date it 1 February 2026. Expected: it waits until the goods are counted.
- [ ] **9. Advance.** Record an advance of 10,500 INR you already paid, dated 2 February 2026. Expected: one payment, even after a double click. No money moves.

## Shipment and receiving

- [ ] **10. Ship.** The supplier creates a shipment of 100 with carrier and airway bill. Expected: dispatch is refused until the commercial invoice and packing list are uploaded.
- [ ] **11. Track.** In transit, compliance review cleared, in customs, released, delivered. Expected: release is refused before the review is cleared.
- [ ] **12. Receive.** Count 95 accepted, 5 damaged.
- [ ] **13. Inspected.** Expected: shipment inspected, order received.
- [ ] **14. Stock.** Expected: 95 free to sell. Posting the same receipt again adds nothing.
- [ ] **15. Match.** Expected: the bill for 100 is on hold with a difference of 1,750 INR. Ask for credit, approve it, approve the bill. Paid 10,500, credited 1,750, still owed 22,750 INR.

## Cost and price

- [ ] **16. Landed cost.** Add freight 150, customs 50, packaging 30, other 20 dollars. Finalize. Expected: goods 399.00 + costs 250.00 = 649.00 dollars, 6.83 per unit. Costs are now locked.
- [ ] **17. Price.** Set 19.99. Expected: margin is shown before saving, and the price history has one entry.

## Shopify and fulfillment

- [ ] **18. Publish.** Link the warehouse to a location, turn on order messages, publish. Expected in Shopify: photo, price 19.99, 95 available, right collection.
- [ ] **19. Sale.** Buy 2 on the development store with a test payment. Expected: one paid order in Alankara within a minute.
- [ ] **20. Stock agrees.** Expected: 93 free in Alankara and 93 available in Shopify.
- [ ] **21. Pack.** Start picking, print the list, pack.
- [ ] **22. Ship.** Enter carrier and tracking, label cost 5.00. Expected: Shopify shows it as fulfilled with the tracking number. 93 on hand.
- [ ] **23. Invoice.** Open the customer invoice PDF. Expected: business details, tax and total agree with Shopify.

## Money, Books and history

- [ ] **24. Settle.** Add the second INR rate. Record the remaining 22,750 INR, dated 1 March 2026. Expected: bill paid, nothing owed, exchange difference of 2.28 dollars.
- [ ] **25. Books.** Expected: every event is delivered **and** shows the reference Books gave. Find each reference inside Books itself. Waiting without a reference is not a pass.
- [ ] **26. Dashboard.** Choose dates from 1 January 2026 to today. Expected: sales 44.98, gross profit 31.32, stock value 635.34 for 93 units, purchases 420.00. Contribution is 26.32 minus the Shopify fee shown on the order.
- [ ] **27. Repeat.** Send the same order messages again from Shopify, or run the daily job twice. Expected: no second order, stock movement or Books event.
- [ ] **28. History.** Expected: Audit history names who did each step above. Nobody can edit or delete an entry.

## Extra scenarios

- [ ] **Cancel.** Cancel an unshipped order. Its units return once, on both sides.
- [ ] **Partial receipt.** Receive one order in two shipments, 60 then 40. The bill waits for both.
- [ ] **Partial shipment.** Send an order of 2 as two parcels. Shopify shows partly fulfilled, then fulfilled.
- [ ] **Return and refund.** Return 1 unit, inspect as good, refund. Stock goes up by one. The refund says completed only after Shopify confirms it.
- [ ] **Refund started in Shopify.** It appears in Alankara once.
- [ ] **Damaged stock.** Write off 1 unit with a reason. Stock falls on both sides and Books gets the loss.
- [ ] **Overselling.** With 1 unit left, place two orders at the same time. No negative stock, and the second order is flagged.
- [ ] **Shopify failure.** Put a wrong client secret in Vercel, redeploy, change a price. The change waits with a clear error. Restore the secret, retry, and it goes through once.
- [ ] **Books failure.** Switch the Books address off for a while. Events wait, then post once each.
- [ ] **Forged message.** A Shopify message with a wrong signature gets 401 and changes nothing.

## Security

- [ ] Two suppliers in two browsers. Neither sees the other's records, even by pasting the other's page address.
- [ ] A supplier sees no margin, selling price, customer or internal note anywhere, including in the browser's network panel.
- [ ] Each staff role opens only its own pages. A deactivated person loses access at once.
- [ ] Public sign-up is off. Private file links expire.
- [ ] Search the live site's JavaScript for `sb_secret`, `postgres` and `shpss_`. Nothing is found.
- [ ] Vercel logs contain no key, password or payment detail.

## Deployment

- [ ] A failing test on a pull request blocks it, and `main` deploys only after the checks pass.
- [ ] Rolling back to the previous deployment in Vercel works.
- [ ] The five-minute job and the daily job both ran in the last day.
- [ ] One database backup was restored into a separate project.

## Done means

Every box has a date, `docs/STATUS.md` agrees, and the accountant and customs broker have confirmed their parts. Until then this is not production-ready.
