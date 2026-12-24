# Shopify integration

API version 2026-10, Admin GraphQL. The app signs in with its client ID and secret.

## Who owns what

| Field                                                                                               | Owner                     | Direction                                                               |
| --------------------------------------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------- |
| Title, description, type, tags, variants, SKU, barcode, price, weight, origin, customs code, status | Alankara                  | To Shopify. Changes made in Shopify are overwritten by the next publish |
| Photos                                                                                              | Alankara                  | To Shopify, only when the set of photos changes                         |
| Collection by category                                                                              | Alankara at first publish | Afterwards Shopify                                                      |
| Available quantity at the linked location                                                           | Alankara                  | To Shopify, compare-and-set                                             |
| Orders, payments, refunds, customers, returns, payouts                                              | Shopify                   | To Alankara                                                             |
| Fulfillment, tracking, delivered                                                                    | Alankara                  | To Shopify                                                              |
| Refund and cancellation requests                                                                    | Started in either         | Counted here only after Shopify confirms                                |

Products match by Shopify's variant ID, then by SKU.

## Setup

1. In Shopify's Dev Dashboard create an app in the **same organization as the store**. The client ID and secret sign-in works only then.
2. Give it these scopes: `read_products, write_products, read_inventory, write_inventory, read_locations, read_orders, write_orders, read_merchant_managed_fulfillment_orders, write_merchant_managed_fulfillment_orders, read_fulfillments, write_fulfillments, read_returns, read_publications, write_publications, read_shopify_payments_payouts, read_customers`. Orders older than 60 days also need `read_all_orders`.
3. Request access to protected customer data (name, email, address, phone), or orders arrive without them.
4. Install it on the store and set `SHOPIFY_SHOP`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET`.
5. In Alankara, Shopify page: link the warehouse to a location, then press **Turn on order messages**.

## Check on a development store first

- Scope names and the protected data request.
- A second publish without `collections` and `files` leaves them as they are.
- Order, partial fulfillment, tracking, refund, cancellation and return.
- Fees and payouts appear only with Shopify Payments.
