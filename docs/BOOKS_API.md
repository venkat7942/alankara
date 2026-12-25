# Druthion Books event contract, version 1

**Status: proposed, pending verification.** Druthion Books' real API was not available. The `docs/BOOKS_API.md` in the earlier storefront was also our own proposal and covered only paid and refunded sales invoices. This version replaces it. If Books works differently, change only `apps/api/src/integrations/books/adapter.ts` and `booksEnvelope` in `apps/api/src/services/jobs.ts`.

## Sending

`POST {BOOKS_EVENTS_URL}`

| Header                 | Value                                                                         |
| ---------------------- | ----------------------------------------------------------------------------- |
| `Idempotency-Key`      | Same as `idempotency_key` in the body                                         |
| `X-Alankara-Signature` | `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body" with BOOKS_SIGNING_SECRET>` |

```json
{
  "version": "1",
  "event_id": "6b0c...",
  "business_id": "90af...",
  "type": "supplier.bill.created",
  "source_type": "supplier_bill",
  "source_record_id": "1d2e...",
  "transaction_date": "2026-02-01",
  "currency": "INR",
  "amount_minor": 3500000,
  "exchange_rate": "0.01200000",
  "usd_amount_minor": 42000,
  "lines": [{ "quantity": 100, "unit_cost_minor": 35000, "amount_minor": 3500000 }],
  "references": { "bill": "BILL-00001", "purchase_order": "PO-00001" },
  "idempotency_key": "supplier.bill.created:1d2e...",
  "created_at": "2026-02-01T10:00:00.000Z"
}
```

Books must answer with a 2xx status and its own reference: `{ "reference": "JE-1042" }`. **Without a reference the event is not marked delivered.** The same `event_id` again must return the same reference and post nothing new. A 4xx other than 408 and 429 stops the event until a person retries it. Other failures are retried.

## Checking

`GET {BOOKS_EVENTS_URL}/{event_id}` with a signature over the text `/{event_id}`. Answer `{ "reference": "..." }`, or 404 if unknown. Used when an answer was lost.

## Events

| Type                                                 | When                                                                                                            | Amount                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| supplier.bill.created                                | Bill approved                                                                                                   | Bill total in its currency                                              |
| supplier.credit.created                              | Credit approved, and its bill approved                                                                          | Credit                                                                  |
| supplier.refund.received                             | A supplier paid an unused credit back and you wrote it down                                                     | Amount received                                                         |
| supplier.advance.recorded, supplier.payment.recorded | Payment written down                                                                                            | Amount paid                                                             |
| foreign_exchange.adjustment                          | A payment is used on a bill at another rate                                                                     | Dollars. Positive: more dollars were paid than the bill was recorded at |
| freight.recorded, customs.recorded                   | Shipment cost added. Freight covers insurance, brokerage, packaging and other. Removing a cost sends a negative | Cost                                                                    |
| inventory.received                                   | Accepted units received                                                                                         | Dollars, at order price                                                 |
| inventory.adjusted                                   | Count corrected, landed cost finalized (the extra value), or a customer return restocked                        | Dollars, can be negative                                                |
| inventory.written_off                                | Stock written off                                                                                               | Negative dollars                                                        |
| sales.invoice.created                                | Shopify confirms payment                                                                                        | Order total with tax                                                    |
| customer.payment.received                            | Money received, each part once                                                                                  | Amount                                                                  |
| shopify.fee.recorded                                 | Fee reported by Shopify                                                                                         | Fee                                                                     |
| order.fulfilled                                      | Parcel shipped                                                                                                  | Landed cost of the units, oldest first. Label cost is in `references`   |
| customer.refund.completed                            | Shopify confirms a refund                                                                                       | Refund                                                                  |
| shopify.payout.received                              | Payout is paid                                                                                                  | Net amount                                                              |

Books decides the accounts and journal entries. Events are sent oldest first.
