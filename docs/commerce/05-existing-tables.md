# Tables you have today

65 tables, read from the database itself on December 25, 2026. New tables are in the [data dictionary](04-data-dictionary.md).

## Company and people

### `businesses`

Your company: name, address, currency and settings. One row.

| Column          | Type        | Required | Links to |
| --------------- | ----------- | -------- | -------- |
| `id`            | uuid        | Yes      |          |
| `singleton`     | boolean     | Yes      |          |
| `name`          | text        | Yes      |          |
| `legal_name`    | text        | Yes      |          |
| `email`         | text        | Yes      |          |
| `phone`         | text        | Yes      |          |
| `address`       | jsonb       | Yes      |          |
| `tax_id`        | text        | Yes      |          |
| `base_currency` | text        | Yes      |          |
| `settings`      | jsonb       | Yes      |          |
| `updated_at`    | timestamptz | Yes      |          |

### `profiles`

People who can sign in.

| Column       | Type        | Required | Links to |
| ------------ | ----------- | -------- | -------- |
| `user_id`    | uuid        | Yes      | `users`  |
| `email`      | text        | Yes      |          |
| `full_name`  | text        | Yes      |          |
| `active`     | boolean     | Yes      |          |
| `created_at` | timestamptz | Yes      |          |

### `staff_roles`

What each staff member may do.

| Column       | Type        | Required | Links to   |
| ------------ | ----------- | -------- | ---------- |
| `user_id`    | uuid        | Yes      | `profiles` |
| `role`       | text        | Yes      |            |
| `granted_by` | uuid        | No       |            |
| `created_at` | timestamptz | Yes      |            |

### `warehouses`

Warehouses.

| Column       | Type        | Required | Links to |
| ------------ | ----------- | -------- | -------- |
| `id`         | uuid        | Yes      |          |
| `code`       | text        | Yes      |          |
| `name`       | text        | Yes      |          |
| `address`    | jsonb       | Yes      |          |
| `is_default` | boolean     | Yes      |          |
| `active`     | boolean     | Yes      |          |
| `created_at` | timestamptz | Yes      |          |

### `bins`

Shelves inside a warehouse.

| Column         | Type    | Required | Links to     |
| -------------- | ------- | -------- | ------------ |
| `id`           | uuid    | Yes      |              |
| `warehouse_id` | uuid    | Yes      | `warehouses` |
| `rack`         | text    | Yes      |              |
| `code`         | text    | Yes      |              |
| `active`       | boolean | Yes      |              |

### `currencies`

Currencies in use.

| Column         | Type    | Required | Links to |
| -------------- | ------- | -------- | -------- |
| `code`         | text    | Yes      |          |
| `name`         | text    | Yes      |          |
| `minor_digits` | integer | Yes      |          |
| `active`       | boolean | Yes      |          |

### `exchange_rates`

Daily rates to the US dollar.

| Column         | Type        | Required | Links to     |
| -------------- | ----------- | -------- | ------------ |
| `id`           | uuid        | Yes      |              |
| `currency`     | text        | Yes      | `currencies` |
| `rate_date`    | date        | Yes      |              |
| `usd_per_unit` | numeric     | Yes      |              |
| `source`       | text        | Yes      |              |
| `created_by`   | uuid        | No       |              |
| `created_at`   | timestamptz | Yes      |              |

## Suppliers and buying

### `suppliers`

Suppliers.

| Column               | Type        | Required | Links to     |
| -------------------- | ----------- | -------- | ------------ |
| `id`                 | uuid        | Yes      |              |
| `status`             | text        | Yes      |              |
| `name`               | text        | Yes      |              |
| `legal_name`         | text        | Yes      |              |
| `contact_name`       | text        | Yes      |              |
| `email`              | text        | Yes      |              |
| `phone`              | text        | Yes      |              |
| `address`            | jsonb       | Yes      |              |
| `country`            | text        | Yes      |              |
| `tax_registration`   | text        | Yes      |              |
| `payment_terms`      | text        | Yes      |              |
| `payment_terms_days` | integer     | Yes      |              |
| `default_currency`   | text        | Yes      | `currencies` |
| `created_at`         | timestamptz | Yes      |              |
| `updated_at`         | timestamptz | Yes      |              |

### `supplier_notes`

Private notes about a supplier.

| Column        | Type        | Required | Links to    |
| ------------- | ----------- | -------- | ----------- |
| `id`          | uuid        | Yes      |             |
| `supplier_id` | uuid        | Yes      | `suppliers` |
| `body`        | text        | Yes      |             |
| `created_by`  | uuid        | No       |             |
| `created_at`  | timestamptz | Yes      |             |

### `supplier_users`

Which supplier a portal login belongs to.

| Column        | Type        | Required | Links to    |
| ------------- | ----------- | -------- | ----------- |
| `user_id`     | uuid        | Yes      | `profiles`  |
| `supplier_id` | uuid        | Yes      | `suppliers` |
| `created_at`  | timestamptz | Yes      |             |

### `supplier_invitations`

Invitations to the supplier portal.

| Column        | Type        | Required | Links to    |
| ------------- | ----------- | -------- | ----------- |
| `id`          | uuid        | Yes      |             |
| `supplier_id` | uuid        | Yes      | `suppliers` |
| `email`       | text        | Yes      |             |
| `token_hash`  | text        | Yes      |             |
| `expires_at`  | timestamptz | Yes      |             |
| `accepted_at` | timestamptz | No       |             |
| `revoked_at`  | timestamptz | No       |             |
| `created_by`  | uuid        | No       |             |
| `created_at`  | timestamptz | Yes      |             |

### `proposals`

Product ideas sent by suppliers.

| Column               | Type        | Required | Links to     |
| -------------------- | ----------- | -------- | ------------ |
| `id`                 | uuid        | Yes      |              |
| `supplier_id`        | uuid        | Yes      | `suppliers`  |
| `status`             | text        | Yes      |              |
| `name`               | text        | Yes      |              |
| `description`        | text        | Yes      |              |
| `category`           | text        | Yes      |              |
| `manufacturer`       | text        | Yes      |              |
| `source_location`    | text        | Yes      |              |
| `origin_country`     | text        | Yes      |              |
| `hs_code`            | text        | Yes      |              |
| `currency`           | text        | Yes      | `currencies` |
| `unit_cost_minor`    | bigint      | Yes      |              |
| `moq`                | integer     | Yes      |              |
| `available_quantity` | integer     | Yes      |              |
| `lead_time_days`     | integer     | Yes      |              |
| `weight_g`           | integer     | Yes      |              |
| `length_mm`          | integer     | Yes      |              |
| `width_mm`           | integer     | Yes      |              |
| `height_mm`          | integer     | Yes      |              |
| `packaging`          | text        | Yes      |              |
| `payment_terms`      | text        | Yes      |              |
| `supplier_sku`       | text        | Yes      |              |
| `variants`           | jsonb       | Yes      |              |
| `decision_note`      | text        | Yes      |              |
| `product_id`         | uuid        | No       | `products`   |
| `created_at`         | timestamptz | Yes      |              |
| `updated_at`         | timestamptz | Yes      |              |

### `proposal_messages`

Discussion of a proposal.

| Column                    | Type        | Required | Links to    |
| ------------------------- | ----------- | -------- | ----------- |
| `id`                      | uuid        | Yes      |             |
| `proposal_id`             | uuid        | Yes      | `proposals` |
| `side`                    | text        | Yes      |             |
| `body`                    | text        | Yes      |             |
| `offered_unit_cost_minor` | bigint      | No       |             |
| `offered_moq`             | integer     | No       |             |
| `created_by`              | uuid        | No       |             |
| `created_at`              | timestamptz | Yes      |             |

### `supplier_products`

Which supplier sells a variant, at what price.

| Column            | Type        | Required | Links to    |
| ----------------- | ----------- | -------- | ----------- |
| `supplier_id`     | uuid        | Yes      | `suppliers` |
| `variant_id`      | uuid        | Yes      | `variants`  |
| `supplier_sku`    | text        | Yes      |             |
| `currency`        | text        | Yes      |             |
| `unit_cost_minor` | bigint      | Yes      |             |
| `moq`             | integer     | Yes      |             |
| `lead_time_days`  | integer     | Yes      |             |
| `updated_at`      | timestamptz | Yes      |             |

### `sourcing_requests`

Requests for quotes.

| Column        | Type        | Required | Links to   |
| ------------- | ----------- | -------- | ---------- |
| `id`          | uuid        | Yes      |            |
| `number`      | text        | Yes      |            |
| `status`      | text        | Yes      |            |
| `title`       | text        | Yes      |            |
| `description` | text        | Yes      |            |
| `variant_id`  | uuid        | No       | `variants` |
| `quantity`    | integer     | Yes      |            |
| `needed_by`   | date        | No       |            |
| `created_by`  | uuid        | No       |            |
| `created_at`  | timestamptz | Yes      |            |

### `sourcing_request_suppliers`

Suppliers asked to quote.

| Column        | Type | Required | Links to            |
| ------------- | ---- | -------- | ------------------- |
| `request_id`  | uuid | Yes      | `sourcing_requests` |
| `supplier_id` | uuid | Yes      | `suppliers`         |

### `quotations`

Quotes received.

| Column            | Type        | Required | Links to            |
| ----------------- | ----------- | -------- | ------------------- |
| `id`              | uuid        | Yes      |                     |
| `request_id`      | uuid        | Yes      | `sourcing_requests` |
| `supplier_id`     | uuid        | Yes      | `suppliers`         |
| `status`          | text        | Yes      |                     |
| `currency`        | text        | Yes      | `currencies`        |
| `unit_cost_minor` | bigint      | Yes      |                     |
| `moq`             | integer     | Yes      |                     |
| `lead_time_days`  | integer     | Yes      |                     |
| `valid_until`     | date        | No       |                     |
| `notes`           | text        | Yes      |                     |
| `created_at`      | timestamptz | Yes      |                     |

### `requisitions`

Internal requests to buy more.

| Column              | Type        | Required | Links to          |
| ------------------- | ----------- | -------- | ----------------- |
| `id`                | uuid        | Yes      |                   |
| `number`            | text        | Yes      |                   |
| `status`            | text        | Yes      |                   |
| `variant_id`        | uuid        | Yes      | `variants`        |
| `quantity`          | integer     | Yes      |                   |
| `reason`            | text        | Yes      |                   |
| `requested_by`      | uuid        | No       |                   |
| `purchase_order_id` | uuid        | No       | `purchase_orders` |
| `created_at`        | timestamptz | Yes      |                   |

### `purchase_orders`

Purchase orders.

| Column               | Type        | Required | Links to     |
| -------------------- | ----------- | -------- | ------------ |
| `id`                 | uuid        | Yes      |              |
| `number`             | text        | Yes      |              |
| `status`             | text        | Yes      |              |
| `supplier_id`        | uuid        | Yes      | `suppliers`  |
| `warehouse_id`       | uuid        | Yes      | `warehouses` |
| `currency`           | text        | Yes      | `currencies` |
| `fx_rate`            | numeric     | Yes      |              |
| `fx_date`            | date        | Yes      |              |
| `total_minor`        | bigint      | Yes      |              |
| `advance_bp`         | integer     | Yes      |              |
| `expected_ship_date` | date        | No       |              |
| `payment_terms`      | text        | Yes      |              |
| `notes`              | text        | Yes      |              |
| `created_by`         | uuid        | No       |              |
| `approved_by`        | uuid        | No       |              |
| `approved_at`        | timestamptz | No       |              |
| `response_note`      | text        | Yes      |              |
| `created_at`         | timestamptz | Yes      |              |

### `po_lines`

Products on a purchase order, with running counts.

| Column              | Type    | Required | Links to          |
| ------------------- | ------- | -------- | ----------------- |
| `id`                | uuid    | Yes      |                   |
| `purchase_order_id` | uuid    | Yes      | `purchase_orders` |
| `variant_id`        | uuid    | Yes      | `variants`        |
| `description`       | text    | Yes      |                   |
| `supplier_sku`      | text    | Yes      |                   |
| `quantity`          | integer | Yes      |                   |
| `unit_cost_minor`   | bigint  | Yes      |                   |
| `shipped`           | integer | Yes      |                   |
| `received`          | integer | Yes      |                   |
| `accepted`          | integer | Yes      |                   |
| `damaged`           | integer | Yes      |                   |
| `rejected`          | integer | Yes      |                   |
| `missing`           | integer | Yes      |                   |
| `billed`            | integer | Yes      |                   |

### `po_milestones`

Production progress reported by the supplier.

| Column              | Type        | Required | Links to          |
| ------------------- | ----------- | -------- | ----------------- |
| `id`                | uuid        | Yes      |                   |
| `purchase_order_id` | uuid        | Yes      | `purchase_orders` |
| `title`             | text        | Yes      |                   |
| `percent`           | integer     | Yes      |                   |
| `note`              | text        | Yes      |                   |
| `created_by`        | uuid        | No       |                   |
| `created_at`        | timestamptz | Yes      |                   |

## Shipping and receiving

### `shipments`

Shipments from suppliers.

| Column                   | Type        | Required | Links to     |
| ------------------------ | ----------- | -------- | ------------ |
| `id`                     | uuid        | Yes      |              |
| `number`                 | text        | Yes      |              |
| `status`                 | text        | Yes      |              |
| `supplier_id`            | uuid        | Yes      | `suppliers`  |
| `warehouse_id`           | uuid        | Yes      | `warehouses` |
| `origin`                 | text        | Yes      |              |
| `origin_country`         | text        | Yes      |              |
| `carrier`                | text        | Yes      |              |
| `tracking_number`        | text        | Yes      |              |
| `airway_bill`            | text        | Yes      |              |
| `cartons`                | integer     | Yes      |              |
| `weight_g`               | integer     | Yes      |              |
| `customs_classification` | text        | Yes      |              |
| `expected_at`            | date        | No       |              |
| `dispatched_at`          | timestamptz | No       |              |
| `delivered_at`           | timestamptz | No       |              |
| `exception_note`         | text        | Yes      |              |
| `created_by`             | uuid        | No       |              |
| `created_at`             | timestamptz | Yes      |              |

### `shipment_compliance`

Import check of a shipment.

| Column        | Type        | Required | Links to    |
| ------------- | ----------- | -------- | ----------- |
| `shipment_id` | uuid        | Yes      | `shipments` |
| `status`      | text        | Yes      |             |
| `notes`       | text        | Yes      |             |
| `reviewed_by` | uuid        | No       |             |
| `reviewed_at` | timestamptz | No       |             |

### `shipment_lines`

Products in a shipment.

| Column        | Type    | Required | Links to    |
| ------------- | ------- | -------- | ----------- |
| `id`          | uuid    | Yes      |             |
| `shipment_id` | uuid    | Yes      | `shipments` |
| `po_line_id`  | uuid    | Yes      | `po_lines`  |
| `quantity`    | integer | Yes      |             |
| `received`    | integer | Yes      |             |
| `missing`     | integer | Yes      |             |

### `shipment_costs`

Freight, duty and other costs.

| Column          | Type        | Required | Links to     |
| --------------- | ----------- | -------- | ------------ |
| `id`            | uuid        | Yes      |              |
| `shipment_id`   | uuid        | Yes      | `shipments`  |
| `type`          | text        | Yes      |              |
| `description`   | text        | Yes      |              |
| `currency`      | text        | Yes      | `currencies` |
| `amount_minor`  | bigint      | Yes      |              |
| `fx_rate`       | numeric     | Yes      |              |
| `fx_date`       | date        | Yes      |              |
| `base_minor`    | bigint      | Yes      |              |
| `allocation`    | text        | Yes      |              |
| `manual_shares` | jsonb       | No       |              |
| `from_supplier` | boolean     | Yes      |              |
| `voided`        | boolean     | Yes      |              |
| `created_by`    | uuid        | No       |              |
| `created_at`    | timestamptz | Yes      |              |

### `receipts`

One count of delivered goods.

| Column            | Type        | Required | Links to     |
| ----------------- | ----------- | -------- | ------------ |
| `id`              | uuid        | Yes      |              |
| `number`          | text        | Yes      |              |
| `shipment_id`     | uuid        | Yes      | `shipments`  |
| `warehouse_id`    | uuid        | Yes      | `warehouses` |
| `idempotency_key` | text        | Yes      |              |
| `note`            | text        | Yes      |              |
| `received_by`     | uuid        | No       |              |
| `created_at`      | timestamptz | Yes      |              |

### `receipt_lines`

Counted units: accepted, damaged, rejected, missing.

| Column             | Type    | Required | Links to         |
| ------------------ | ------- | -------- | ---------------- |
| `id`               | uuid    | Yes      |                  |
| `receipt_id`       | uuid    | Yes      | `receipts`       |
| `shipment_line_id` | uuid    | Yes      | `shipment_lines` |
| `po_line_id`       | uuid    | Yes      | `po_lines`       |
| `variant_id`       | uuid    | Yes      | `variants`       |
| `bin_id`           | uuid    | Yes      | `bins`           |
| `batch_number`     | text    | Yes      |                  |
| `received`         | integer | Yes      |                  |
| `accepted`         | integer | Yes      |                  |
| `damaged`          | integer | Yes      |                  |
| `rejected`         | integer | Yes      |                  |
| `missing`          | integer | Yes      |                  |
| `note`             | text    | Yes      |                  |

### `landed_cost_runs`

One calculation of the full cost of a shipment.

| Column           | Type        | Required | Links to    |
| ---------------- | ----------- | -------- | ----------- |
| `id`             | uuid        | Yes      |             |
| `shipment_id`    | uuid        | Yes      | `shipments` |
| `status`         | text        | Yes      |             |
| `absorb_losses`  | boolean     | Yes      |             |
| `purchase_minor` | bigint      | Yes      |             |
| `expenses_minor` | bigint      | Yes      |             |
| `total_minor`    | bigint      | Yes      |             |
| `snapshot`       | jsonb       | Yes      |             |
| `created_by`     | uuid        | No       |             |
| `created_at`     | timestamptz | Yes      |             |

### `landed_cost_lines`

Full cost per unit from that calculation.

| Column            | Type    | Required | Links to           |
| ----------------- | ------- | -------- | ------------------ |
| `id`              | uuid    | Yes      |                    |
| `run_id`          | uuid    | Yes      | `landed_cost_runs` |
| `lot_id`          | uuid    | Yes      | `lots`             |
| `variant_id`      | uuid    | Yes      | `variants`         |
| `quantity`        | integer | Yes      |                    |
| `purchase_minor`  | bigint  | Yes      |                    |
| `allocated`       | jsonb   | Yes      |                    |
| `expenses_minor`  | bigint  | Yes      |                    |
| `total_minor`     | bigint  | Yes      |                    |
| `unit_cost_minor` | numeric | Yes      |                    |

## Bills and payments

### `supplier_bills`

Supplier invoices.

| Column                    | Type        | Required | Links to          |
| ------------------------- | ----------- | -------- | ----------------- |
| `id`                      | uuid        | Yes      |                   |
| `number`                  | text        | Yes      |                   |
| `status`                  | text        | Yes      |                   |
| `supplier_id`             | uuid        | Yes      | `suppliers`       |
| `purchase_order_id`       | uuid        | Yes      | `purchase_orders` |
| `supplier_invoice_number` | text        | Yes      |                   |
| `invoice_date`            | date        | Yes      |                   |
| `due_date`                | date        | Yes      |                   |
| `currency`                | text        | Yes      |                   |
| `other_charges_minor`     | bigint      | Yes      |                   |
| `total_minor`             | bigint      | Yes      |                   |
| `credited_minor`          | bigint      | Yes      |                   |
| `paid_minor`              | bigint      | Yes      |                   |
| `fx_rate`                 | numeric     | Yes      |                   |
| `fx_date`                 | date        | Yes      |                   |
| `approved_by`             | uuid        | No       |                   |
| `approved_at`             | timestamptz | No       |                   |
| `note`                    | text        | Yes      |                   |
| `created_by`              | uuid        | No       |                   |
| `created_at`              | timestamptz | Yes      |                   |

### `supplier_bill_lines`

Lines of a supplier invoice.

| Column            | Type    | Required | Links to         |
| ----------------- | ------- | -------- | ---------------- |
| `id`              | uuid    | Yes      |                  |
| `bill_id`         | uuid    | Yes      | `supplier_bills` |
| `po_line_id`      | uuid    | Yes      | `po_lines`       |
| `quantity`        | integer | Yes      |                  |
| `unit_cost_minor` | bigint  | Yes      |                  |

### `match_exceptions`

Differences between order, receipt and bill.

| Column             | Type        | Required | Links to           |
| ------------------ | ----------- | -------- | ------------------ |
| `id`               | uuid        | Yes      |                    |
| `bill_id`          | uuid        | Yes      | `supplier_bills`   |
| `po_line_id`       | uuid        | No       | `po_lines`         |
| `type`             | text        | Yes      |                    |
| `expected`         | text        | Yes      |                    |
| `actual`           | text        | Yes      |                    |
| `difference_minor` | bigint      | Yes      |                    |
| `status`           | text        | Yes      |                    |
| `resolution`       | text        | No       |                    |
| `resolution_note`  | text        | Yes      |                    |
| `credit_id`        | uuid        | No       | `supplier_credits` |
| `resolved_by`      | uuid        | No       |                    |
| `resolved_at`      | timestamptz | No       |                    |
| `created_at`       | timestamptz | Yes      |                    |

### `supplier_credits`

Credit notes from suppliers.

| Column         | Type        | Required | Links to           |
| -------------- | ----------- | -------- | ------------------ |
| `id`           | uuid        | Yes      |                    |
| `number`       | text        | Yes      |                    |
| `status`       | text        | Yes      |                    |
| `supplier_id`  | uuid        | Yes      | `suppliers`        |
| `bill_id`      | uuid        | Yes      | `supplier_bills`   |
| `return_id`    | uuid        | No       | `supplier_returns` |
| `currency`     | text        | Yes      |                    |
| `amount_minor` | bigint      | Yes      |                    |
| `reason`       | text        | Yes      |                    |
| `created_by`   | uuid        | No       |                    |
| `approved_by`  | uuid        | No       |                    |
| `approved_at`  | timestamptz | No       |                    |
| `created_at`   | timestamptz | Yes      |                    |

### `supplier_payments`

Payments you made and recorded.

| Column              | Type        | Required | Links to          |
| ------------------- | ----------- | -------- | ----------------- |
| `id`                | uuid        | Yes      |                   |
| `number`            | text        | Yes      |                   |
| `kind`              | text        | Yes      |                   |
| `supplier_id`       | uuid        | Yes      | `suppliers`       |
| `purchase_order_id` | uuid        | No       | `purchase_orders` |
| `bill_id`           | uuid        | No       | `supplier_bills`  |
| `currency`          | text        | Yes      |                   |
| `amount_minor`      | bigint      | Yes      |                   |
| `fx_rate`           | numeric     | Yes      |                   |
| `fx_date`           | date        | Yes      |                   |
| `base_minor`        | bigint      | Yes      |                   |
| `method`            | text        | Yes      |                   |
| `reference`         | text        | Yes      |                   |
| `paid_on`           | date        | Yes      |                   |
| `idempotency_key`   | text        | Yes      |                   |
| `recorded_by`       | uuid        | No       |                   |
| `created_at`        | timestamptz | Yes      |                   |

### `payment_allocations`

Which bill a payment covers.

| Column         | Type        | Required | Links to            |
| -------------- | ----------- | -------- | ------------------- |
| `id`           | uuid        | Yes      |                     |
| `payment_id`   | uuid        | Yes      | `supplier_payments` |
| `bill_id`      | uuid        | Yes      | `supplier_bills`    |
| `amount_minor` | bigint      | Yes      |                     |
| `created_at`   | timestamptz | Yes      |                     |

### `supplier_returns`

Goods sent back to a supplier.

| Column              | Type        | Required | Links to          |
| ------------------- | ----------- | -------- | ----------------- |
| `id`                | uuid        | Yes      |                   |
| `number`            | text        | Yes      |                   |
| `status`            | text        | Yes      |                   |
| `supplier_id`       | uuid        | Yes      | `suppliers`       |
| `purchase_order_id` | uuid        | Yes      | `purchase_orders` |
| `reason`            | text        | Yes      |                   |
| `tracking_number`   | text        | Yes      |                   |
| `created_by`        | uuid        | No       |                   |
| `created_at`        | timestamptz | Yes      |                   |

### `supplier_return_lines`

Products sent back.

| Column       | Type    | Required | Links to           |
| ------------ | ------- | -------- | ------------------ |
| `id`         | uuid    | Yes      |                    |
| `return_id`  | uuid    | Yes      | `supplier_returns` |
| `po_line_id` | uuid    | Yes      | `po_lines`         |
| `quantity`   | integer | Yes      |                    |

## Products and stock

### `products`

Products.

| Column              | Type        | Required | Links to |
| ------------------- | ----------- | -------- | -------- |
| `id`                | uuid        | Yes      |          |
| `name`              | text        | Yes      |          |
| `description`       | text        | Yes      |          |
| `category`          | text        | Yes      |          |
| `brand`             | text        | Yes      |          |
| `origin_country`    | text        | Yes      |          |
| `hs_code`           | text        | Yes      |          |
| `status`            | text        | Yes      |          |
| `compliance_status` | text        | Yes      |          |
| `compliance_notes`  | text        | Yes      |          |
| `created_at`        | timestamptz | Yes      |          |
| `updated_at`        | timestamptz | Yes      |          |

### `variants`

The exact item sold, with its own SKU, such as one color.

| Column             | Type        | Required | Links to   |
| ------------------ | ----------- | -------- | ---------- |
| `id`               | uuid        | Yes      |            |
| `product_id`       | uuid        | Yes      | `products` |
| `sku`              | text        | Yes      |            |
| `barcode`          | text        | No       |            |
| `title`            | text        | Yes      |            |
| `attributes`       | jsonb       | Yes      |            |
| `weight_g`         | integer     | Yes      |            |
| `price_minor`      | bigint      | No       |            |
| `price_currency`   | text        | Yes      |            |
| `reorder_level`    | integer     | Yes      |            |
| `reorder_quantity` | integer     | Yes      |            |
| `active`           | boolean     | Yes      |            |
| `created_at`       | timestamptz | Yes      |            |

### `price_history`

Every selling price and the cost behind it.

| Column                   | Type        | Required | Links to   |
| ------------------------ | ----------- | -------- | ---------- |
| `id`                     | bigint      | Yes      |            |
| `variant_id`             | uuid        | Yes      | `variants` |
| `price_minor`            | bigint      | Yes      |            |
| `currency`               | text        | Yes      |            |
| `landed_cost_minor`      | numeric     | No       |            |
| `cost_status`            | text        | No       |            |
| `contribution_minor`     | bigint      | No       |            |
| `contribution_margin_bp` | integer     | No       |            |
| `inputs`                 | jsonb       | Yes      |            |
| `set_by`                 | uuid        | No       |            |
| `created_at`             | timestamptz | Yes      |            |

### `lots`

Units received together, with their cost.

| Column            | Type        | Required | Links to        |
| ----------------- | ----------- | -------- | --------------- |
| `id`              | uuid        | Yes      |                 |
| `variant_id`      | uuid        | Yes      | `variants`      |
| `receipt_line_id` | uuid        | No       | `receipt_lines` |
| `batch_number`    | text        | Yes      |                 |
| `supplier_id`     | uuid        | No       | `suppliers`     |
| `received_at`     | timestamptz | Yes      |                 |
| `unit_cost_minor` | numeric     | Yes      |                 |
| `cost_status`     | text        | Yes      |                 |

### `lot_stock`

Units of a lot in a bin.

| Column    | Type    | Required | Links to |
| --------- | ------- | -------- | -------- |
| `lot_id`  | uuid    | Yes      | `lots`   |
| `bin_id`  | uuid    | Yes      | `bins`   |
| `on_hand` | integer | Yes      |          |

### `variant_stock`

Units on the shelf, held and free, per warehouse.

| Column         | Type    | Required | Links to     |
| -------------- | ------- | -------- | ------------ |
| `variant_id`   | uuid    | Yes      | `variants`   |
| `warehouse_id` | uuid    | Yes      | `warehouses` |
| `on_hand`      | integer | Yes      |              |
| `reserved`     | integer | Yes      |              |
| `available`    | integer | No       |              |

### `inventory_movements`

Every stock change. Cannot be edited.

| Column            | Type        | Required | Links to     |
| ----------------- | ----------- | -------- | ------------ |
| `id`              | bigint      | Yes      |              |
| `idempotency_key` | text        | Yes      |              |
| `variant_id`      | uuid        | Yes      | `variants`   |
| `warehouse_id`    | uuid        | Yes      | `warehouses` |
| `bin_id`          | uuid        | Yes      | `bins`       |
| `lot_id`          | uuid        | Yes      | `lots`       |
| `quantity`        | integer     | Yes      |              |
| `type`            | text        | Yes      |              |
| `unit_cost_minor` | numeric     | Yes      |              |
| `reference_type`  | text        | Yes      |              |
| `reference_id`    | uuid        | No       |              |
| `reason`          | text        | Yes      |              |
| `actor_id`        | uuid        | No       |              |
| `created_at`      | timestamptz | Yes      |              |

## Customers and orders

### `customers`

Customers.

| Column       | Type        | Required | Links to |
| ------------ | ----------- | -------- | -------- |
| `id`         | uuid        | Yes      |          |
| `email`      | text        | No       |          |
| `name`       | text        | Yes      |          |
| `phone`      | text        | Yes      |          |
| `created_at` | timestamptz | Yes      |          |

### `orders`

Customer orders from every channel.

| Column                | Type        | Required | Links to     |
| --------------------- | ----------- | -------- | ------------ |
| `id`                  | uuid        | Yes      |              |
| `number`              | text        | Yes      |              |
| `status`              | text        | Yes      |              |
| `channel`             | text        | Yes      |              |
| `external_id`         | text        | No       |              |
| `external_name`       | text        | Yes      |              |
| `replaces_order_id`   | uuid        | No       | `orders`     |
| `customer_id`         | uuid        | No       | `customers`  |
| `warehouse_id`        | uuid        | Yes      | `warehouses` |
| `currency`            | text        | Yes      |              |
| `subtotal_minor`      | bigint      | Yes      |              |
| `discount_minor`      | bigint      | Yes      |              |
| `shipping_minor`      | bigint      | Yes      |              |
| `tax_minor`           | bigint      | Yes      |              |
| `total_minor`         | bigint      | Yes      |              |
| `paid_minor`          | bigint      | Yes      |              |
| `refunded_minor`      | bigint      | Yes      |              |
| `fees_minor`          | bigint      | Yes      |              |
| `payment_status`      | text        | Yes      |              |
| `fulfillment_status`  | text        | Yes      |              |
| `return_status`       | text        | Yes      |              |
| `shipping_address`    | jsonb       | Yes      |              |
| `invoice_number`      | text        | No       |              |
| `exception`           | text        | Yes      |              |
| `external_updated_at` | timestamptz | No       |              |
| `placed_at`           | timestamptz | Yes      |              |
| `created_at`          | timestamptz | Yes      |              |

### `order_lines`

Products in an order, with the name and price at that time.

| Column             | Type    | Required | Links to   |
| ------------------ | ------- | -------- | ---------- |
| `id`               | uuid    | Yes      |            |
| `order_id`         | uuid    | Yes      | `orders`   |
| `variant_id`       | uuid    | No       | `variants` |
| `external_id`      | text    | No       |            |
| `sku`              | text    | Yes      |            |
| `title`            | text    | Yes      |            |
| `quantity`         | integer | Yes      |            |
| `unit_price_minor` | bigint  | Yes      |            |
| `discount_minor`   | bigint  | Yes      |            |
| `tax_minor`        | bigint  | Yes      |            |
| `fulfilled`        | integer | Yes      |            |
| `cancelled`        | integer | Yes      |            |
| `returned`         | integer | Yes      |            |

### `reservations`

Units held for an order.

| Column          | Type        | Required | Links to      |
| --------------- | ----------- | -------- | ------------- |
| `id`            | uuid        | Yes      |               |
| `order_line_id` | uuid        | Yes      | `order_lines` |
| `variant_id`    | uuid        | Yes      | `variants`    |
| `warehouse_id`  | uuid        | Yes      | `warehouses`  |
| `quantity`      | integer     | Yes      |               |
| `wanted`        | integer     | Yes      |               |
| `expires_at`    | timestamptz | No       |               |
| `created_at`    | timestamptz | Yes      |               |

### `fulfillments`

Parcels to customers.

| Column                | Type        | Required | Links to |
| --------------------- | ----------- | -------- | -------- |
| `id`                  | uuid        | Yes      |          |
| `number`              | text        | Yes      |          |
| `status`              | text        | Yes      |          |
| `order_id`            | uuid        | Yes      | `orders` |
| `carrier`             | text        | Yes      |          |
| `tracking_number`     | text        | Yes      |          |
| `tracking_url`        | text        | Yes      |          |
| `label_url`           | text        | Yes      |          |
| `label_provider`      | text        | Yes      |          |
| `label_external_id`   | text        | No       |          |
| `shipping_cost_minor` | bigint      | Yes      |          |
| `shipped_at`          | timestamptz | No       |          |
| `delivered_at`        | timestamptz | No       |          |
| `created_by`          | uuid        | No       |          |
| `created_at`          | timestamptz | Yes      |          |

### `fulfillment_lines`

Products in a parcel.

| Column           | Type    | Required | Links to       |
| ---------------- | ------- | -------- | -------------- |
| `id`             | uuid    | Yes      |                |
| `fulfillment_id` | uuid    | Yes      | `fulfillments` |
| `order_line_id`  | uuid    | Yes      | `order_lines`  |
| `quantity`       | integer | Yes      |                |

### `fulfillment_lots`

Which lot each parcel unit came from.

| Column                | Type    | Required | Links to            |
| --------------------- | ------- | -------- | ------------------- |
| `id`                  | uuid    | Yes      |                     |
| `fulfillment_line_id` | uuid    | Yes      | `fulfillment_lines` |
| `lot_id`              | uuid    | Yes      | `lots`              |
| `bin_id`              | uuid    | Yes      | `bins`              |
| `quantity`            | integer | Yes      |                     |
| `unit_cost_minor`     | numeric | Yes      |                     |

### `customer_returns`

Customer returns.

| Column        | Type        | Required | Links to |
| ------------- | ----------- | -------- | -------- |
| `id`          | uuid        | Yes      |          |
| `number`      | text        | Yes      |          |
| `status`      | text        | Yes      |          |
| `order_id`    | uuid        | Yes      | `orders` |
| `reason`      | text        | Yes      |          |
| `external_id` | text        | No       |          |
| `created_by`  | uuid        | No       |          |
| `created_at`  | timestamptz | Yes      |          |

### `customer_return_lines`

Products returned.

| Column          | Type    | Required | Links to           |
| --------------- | ------- | -------- | ------------------ |
| `id`            | uuid    | Yes      |                    |
| `return_id`     | uuid    | Yes      | `customer_returns` |
| `order_line_id` | uuid    | Yes      | `order_lines`      |
| `quantity`      | integer | Yes      |                    |
| `restocked`     | integer | Yes      |                    |
| `damaged`       | integer | Yes      |                    |

### `refunds`

Refunds confirmed by the provider.

| Column         | Type        | Required | Links to           |
| -------------- | ----------- | -------- | ------------------ |
| `id`           | uuid        | Yes      |                    |
| `number`       | text        | Yes      |                    |
| `status`       | text        | Yes      |                    |
| `order_id`     | uuid        | Yes      | `orders`           |
| `return_id`    | uuid        | No       | `customer_returns` |
| `external_id`  | text        | No       |                    |
| `currency`     | text        | Yes      |                    |
| `amount_minor` | bigint      | Yes      |                    |
| `reason`       | text        | Yes      |                    |
| `error`        | text        | Yes      |                    |
| `requested_by` | uuid        | No       |                    |
| `completed_at` | timestamptz | No       |                    |
| `created_at`   | timestamptz | Yes      |                    |

### `payouts`

Money paid out by the provider.

| Column        | Type        | Required | Links to |
| ------------- | ----------- | -------- | -------- |
| `id`          | uuid        | Yes      |          |
| `provider`    | text        | Yes      |          |
| `external_id` | text        | Yes      |          |
| `status`      | text        | Yes      |          |
| `currency`    | text        | Yes      |          |
| `net_minor`   | bigint      | Yes      |          |
| `gross_minor` | bigint      | Yes      |          |
| `fees_minor`  | bigint      | Yes      |          |
| `issued_on`   | date        | Yes      |          |
| `summary`     | jsonb       | Yes      |          |
| `created_at`  | timestamptz | Yes      |          |

## Files, history and connections

### `documents`

Every uploaded file, kept private.

| Column             | Type        | Required | Links to |
| ------------------ | ----------- | -------- | -------- |
| `id`               | uuid        | Yes      |          |
| `owner_type`       | text        | Yes      |          |
| `owner_id`         | uuid        | Yes      |          |
| `supplier_id`      | uuid        | No       |          |
| `kind`             | text        | Yes      |          |
| `filename`         | text        | Yes      |          |
| `mime`             | text        | Yes      |          |
| `size_bytes`       | bigint      | Yes      |          |
| `path`             | text        | Yes      |          |
| `uploaded`         | boolean     | Yes      |          |
| `supplier_visible` | boolean     | Yes      |          |
| `sort`             | integer     | Yes      |          |
| `uploaded_by`      | uuid        | No       |          |
| `created_at`       | timestamptz | Yes      |          |

### `audit_events`

Who did what. Cannot be edited.

| Column        | Type        | Required | Links to |
| ------------- | ----------- | -------- | -------- |
| `id`          | bigint      | Yes      |          |
| `actor_id`    | uuid        | No       |          |
| `actor_label` | text        | Yes      |          |
| `action`      | text        | Yes      |          |
| `entity_type` | text        | Yes      |          |
| `entity_id`   | text        | Yes      |          |
| `details`     | jsonb       | Yes      |          |
| `created_at`  | timestamptz | Yes      |          |

### `status_history`

Every status change. Cannot be edited.

| Column        | Type        | Required | Links to |
| ------------- | ----------- | -------- | -------- |
| `id`          | bigint      | Yes      |          |
| `entity_type` | text        | Yes      |          |
| `entity_id`   | uuid        | Yes      |          |
| `from_status` | text        | No       |          |
| `to_status`   | text        | Yes      |          |
| `actor_id`    | uuid        | No       |          |
| `actor_label` | text        | Yes      |          |
| `note`        | text        | Yes      |          |
| `created_at`  | timestamptz | Yes      |          |

### `financial_events`

Entries handed to Druthion Books.

| Column             | Type        | Required | Links to     |
| ------------------ | ----------- | -------- | ------------ |
| `id`               | uuid        | Yes      |              |
| `business_id`      | uuid        | Yes      | `businesses` |
| `type`             | text        | Yes      |              |
| `source_type`      | text        | Yes      |              |
| `source_id`        | uuid        | Yes      |              |
| `transaction_date` | date        | Yes      |              |
| `currency`         | text        | Yes      |              |
| `amount_minor`     | bigint      | Yes      |              |
| `fx_rate`          | numeric     | No       |              |
| `usd_minor`        | bigint      | No       |              |
| `lines`            | jsonb       | Yes      |              |
| `refs`             | jsonb       | Yes      |              |
| `idempotency_key`  | text        | Yes      |              |
| `status`           | text        | Yes      |              |
| `books_reference`  | text        | No       |              |
| `retry_count`      | integer     | Yes      |              |
| `error_history`    | jsonb       | Yes      |              |
| `next_attempt_at`  | timestamptz | Yes      |              |
| `locked_until`     | timestamptz | No       |              |
| `delivered_at`     | timestamptz | No       |              |
| `created_at`       | timestamptz | Yes      |              |

### `outbox`

Messages waiting to go to other systems.

| Column               | Type        | Required | Links to |
| -------------------- | ----------- | -------- | -------- |
| `id`                 | uuid        | Yes      |          |
| `destination`        | text        | Yes      |          |
| `type`               | text        | Yes      |          |
| `payload`            | jsonb       | Yes      |          |
| `idempotency_key`    | text        | Yes      |          |
| `status`             | text        | Yes      |          |
| `external_reference` | text        | No       |          |
| `attempts`           | integer     | Yes      |          |
| `error_history`      | jsonb       | Yes      |          |
| `next_attempt_at`    | timestamptz | Yes      |          |
| `locked_until`       | timestamptz | No       |          |
| `delivered_at`       | timestamptz | No       |          |
| `created_at`         | timestamptz | Yes      |          |

### `webhook_inbox`

Messages received from other systems.

| Column            | Type        | Required | Links to |
| ----------------- | ----------- | -------- | -------- |
| `id`              | uuid        | Yes      |          |
| `provider`        | text        | Yes      |          |
| `event_id`        | text        | Yes      |          |
| `topic`           | text        | Yes      |          |
| `payload`         | jsonb       | Yes      |          |
| `status`          | text        | Yes      |          |
| `attempts`        | integer     | Yes      |          |
| `last_error`      | text        | Yes      |          |
| `next_attempt_at` | timestamptz | Yes      |          |
| `locked_until`    | timestamptz | No       |          |
| `processed_at`    | timestamptz | No       |          |
| `created_at`      | timestamptz | Yes      |          |

### `integration_mappings`

Our record matched to theirs.

| Column        | Type        | Required | Links to |
| ------------- | ----------- | -------- | -------- |
| `id`          | uuid        | Yes      |          |
| `provider`    | text        | Yes      |          |
| `entity`      | text        | Yes      |          |
| `internal_id` | uuid        | Yes      |          |
| `external_id` | text        | Yes      |          |
| `data`        | jsonb       | Yes      |          |
| `synced_at`   | timestamptz | No       |          |
| `created_at`  | timestamptz | Yes      |          |

### `sync_runs`

Result of each sync.

| Column        | Type        | Required | Links to |
| ------------- | ----------- | -------- | -------- |
| `id`          | uuid        | Yes      |          |
| `provider`    | text        | Yes      |          |
| `job`         | text        | Yes      |          |
| `ok`          | boolean     | No       |          |
| `summary`     | jsonb       | Yes      |          |
| `started_at`  | timestamptz | Yes      |          |
| `finished_at` | timestamptz | No       |          |

### `api_clients`

Other systems allowed to use the API.

| Column                | Type        | Required | Links to   |
| --------------------- | ----------- | -------- | ---------- |
| `id`                  | uuid        | Yes      |            |
| `user_id`             | uuid        | Yes      | `profiles` |
| `name`                | text        | Yes      |            |
| `scopes`              | text[]      | Yes      |            |
| `key_hash`            | text        | Yes      |            |
| `key_prefix`          | text        | Yes      |            |
| `requests_per_minute` | integer     | Yes      |            |
| `expires_at`          | timestamptz | No       |            |
| `last_used_at`        | timestamptz | No       |            |
| `revoked_at`          | timestamptz | No       |            |
| `created_by`          | uuid        | No       | `profiles` |
| `created_at`          | timestamptz | Yes      |            |

### `api_usage`

Request counts per client.

| Column      | Type        | Required | Links to      |
| ----------- | ----------- | -------- | ------------- |
| `client_id` | uuid        | Yes      | `api_clients` |
| `minute`    | timestamptz | Yes      |               |
| `requests`  | integer     | Yes      |               |
