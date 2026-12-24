# Workflows

These are the only moves the database allows.

| Record           | Steps                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supplier         | invited, registered, under review, approved, active, suspended. It becomes active when it accepts its first order.                                                         |
| Proposal         | draft, submitted, negotiating, approved or rejected. Rejected or withdrawn can go back to draft.                                                                           |
| Purchase order   | draft, approved, sent, accepted or rejected, in procurement, ready to ship, shipped, partially received, received, closed. Can be cancelled until it is ready to ship.     |
| Inbound shipment | preparing, dispatched, in transit, customs clearance (can be skipped), released, delivered, inspected                                                                      |
| Supplier bill    | submitted, matched or on hold, approved, partially paid, paid. Rejected before approval.                                                                                   |
| Order            | received, payment pending, payment confirmed, picking, packing, ready to ship, shipped, delivered, closed. Payment, fulfillment and return each have their own status too. |
| Customer return  | requested, approved, received, inspected, then refunded, replaced or closed                                                                                                |
| Refund           | requested, processing, completed or failed. A failed one can be tried again.                                                                                               |

## Gates

- Dispatch needs a carrier, a tracking number or airway bill, a commercial invoice and a packing list.
- Release and delivery need the import compliance review to be cleared.
- A shipment becomes inspected only when every unit is counted as accepted, damaged, rejected or missing.
- Publishing needs compliance cleared, a price, and a warehouse linked to a Shopify location.

## Three-way match

A bill waits until its goods are counted, then each line is compared: billed units against accepted units (less other bills), billed price against order price, and charges the order does not have. Differences above the tolerances in Settings put it on hold. Each ends as an approved credit note or a written acceptance. On approval, advances on that order are used first.

## Landed cost

Goods are the accepted units at the order price and the order's rate. Damaged, rejected and missing units are left out, because they are normally credited; tick the box to spread their cost over the good units instead. Each expense is shared by units, weight, value or amounts you enter, and always adds up exactly. Finalizing locks the shipment's costs. Orders shipped before that keep the cost they were shipped at.

## Stock and Shopify

1. A Shopify order takes the units out of Shopify's available number by itself.
2. We import the order and reserve the same units. Our free number drops by the same amount.
3. We only ever send Shopify a total, and only if its number is still the one we last read. If it changed, new orders are imported first. So one sale is never taken twice, and a sale made in between is not overwritten.
