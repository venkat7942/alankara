# Database

Migrations are in `supabase/migrations`, in order: foundation, purchasing, sales and integrations, access, queue privacy, API clients.

| Area                   | Tables                                                                                                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| People and settings    | businesses, profiles, staff_roles, supplier_users, supplier_invitations, currencies, exchange_rates, warehouses, bins                                                                              |
| Suppliers and sourcing | suppliers, supplier_notes, proposals, proposal_messages, supplier_products, sourcing_requests, sourcing_request_suppliers, quotations, requisitions                                                |
| Products               | products, variants, price_history, documents                                                                                                                                                       |
| Purchasing             | purchase_orders, po_lines, po_milestones, supplier_bills, supplier_bill_lines, match_exceptions, supplier_credits, supplier_payments, payment_allocations, supplier_returns, supplier_return_lines |
| Logistics and cost     | shipments, shipment_lines, shipment_compliance, shipment_costs, receipts, receipt_lines, landed_cost_runs, landed_cost_lines                                                                       |
| Stock                  | lots, lot_stock, variant_stock, inventory_movements, reservations                                                                                                                                  |
| Sales                  | customers, orders, order_lines, fulfillments, fulfillment_lines, fulfillment_lots, customer_returns, customer_return_lines, refunds, payouts                                                       |
| Integration            | financial_events, outbox, webhook_inbox, integration_mappings, sync_runs, api_clients, api_usage                                                                                                   |
| History                | audit_events, status_history (both append-only)                                                                                                                                                    |

## Conventions

- `*_minor` is a whole number of cents or paise, next to a currency. Unit costs keep 4 more decimals.
- Rates are US dollars for one unit of the currency. Each document stores the rate and date it used.
- `*_bp` is a percentage in basis points.

## Who can read what

Row level security is on for every table. Visitors can read nothing and nobody can write directly. Administrators and auditors read everything. Other roles read their part, listed in `20261224000400_access.sql`. Suppliers read only their own proposals, quotes, orders (after sending), shipments, bills, credits, payments and documents. There is no supplier rule at all on products, prices, stock, customers, orders, landed cost, notes or audit, so those stay closed.

Staff cannot read what a queued message holds (`outbox.payload`), because an email can carry a password link. Of an API key only a hash is stored, and no signed-in person can read it. Requests with a key read as a hidden person that cannot sign in, so row level security applies to them too.

Files are in the private `documents` bucket. Links last ten minutes and are made only for documents the person's database rules let them see.

After changing a migration run `npm run db:types`.
