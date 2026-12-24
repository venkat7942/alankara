# Requirements

Two briefs were supplied. The later one, "Important business requirements update", wins wherever they differ.

## The business

Indian suppliers propose products. We approve some, order them in rupees, and receive them in a US warehouse. We work out what each unit really cost, set a dollar price, and sell through Shopify. We ship to customers ourselves. Druthion Books does the accounting.

## In scope

| Phase                     | What it covers                                                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Foundation              | Sign-in, 7 staff roles, supplier isolation, warehouses and bins, currencies and rates, private documents, audit history, settings       |
| 2 Supplier portal         | Invitation, registration, products with photos, negotiation, quotes, order response, progress, invoices, shipments, payment status      |
| 3 Source to pay           | Proposal review, comparison, requisitions, purchase orders and PDF, advances, bills, three-way match, credits, returns, payment records |
| 4 International logistics | Carrier, airway bill, documents, costs, compliance review, problems, many orders per shipment and many shipments per order              |
| 5 Inventory               | Receipts, inspection, batches, bins, transfers, corrections, reservations, reorder levels, movement ledger, age                         |
| 6 Landed cost and pricing | Rupee cost and rate kept, 4 ways to share expenses, estimate and final, margins, snapshots                                              |
| 7 Shopify                 | Publish, photos, stock, orders, fulfillment, tracking, cancellation, returns, refunds, payouts                                          |
| 8 Order to cash           | Pipeline from received to closed, picking list, packing slip, labels, invoice PDF, partial shipping, returns, replacements              |
| 9 Druthion Books          | 16 event types, transactional outbox, retry, reconciliation                                                                             |
| 10 Dashboard              | All listed figures with filters and drill-down                                                                                          |

## Decided from the briefs

- Shopify is the store. The direct storefront, Stripe checkout, loyalty points and customer chat of the first brief are not built here. `orders.channel` and reservations with an expiry are ready for a direct channel.
- The first brief's sales opportunities (new, contacted, qualified) are not built: the update says the sales pipeline should track actual retail orders.
- One business per installation. Its ID is on every Books event.
- Money is never moved to suppliers. The app only records payments made elsewhere.
