# Data dictionary and ER diagrams

The database has 65 tables today. This plan adds 21 tables and 45 columns, and removes nothing. The full list of today's tables is in [Tables you have today](05-existing-tables.md).

These definitions were run against a local copy of the database and then undone, so they are known to fit the current tables. Nothing was applied to your Supabase project.

How to read it:

- Money is a whole number in the smallest unit (cents or paise) in columns ending in `_minor`, with the currency beside it. This is the rule the app already follows.
- Percentages end in `_bp`: 10000 is 100%.
- Times are stored in UTC and shown in your business time zone.
- "Standard or source" names the field in Zoho Inventory, Shopify, Google Merchant Center or an official standard that this column matches.

## 1. Catalog and website

```mermaid
erDiagram
  categories |o--o{ categories : "parent_id"
  documents |o--o{ categories : "image_document_id"
  categories |o--o{ products : "category_id"
  products ||--o{ variants : "product_id"
  attributes ||--o{ attribute_choices : "attribute_id"
  categories ||--o{ category_attributes : "category_id"
  attributes ||--o{ category_attributes : "attribute_id"
  documents |o--o{ collections : "image_document_id"
  collections ||--o{ collection_products : "collection_id"
  products ||--o{ collection_products : "product_id"
  products ||--o{ product_images : "product_id"
  variants |o--o{ product_images : "variant_id"
  documents ||--o{ product_images : "document_id"
  products ||--o{ related_products : "product_id"
  products ||--o{ related_products : "related_id"
  categories {
    uuid id
    uuid parent_id
    text name
    text name_local
    text slug
    text description
    uuid image_document_id
  }
  products {
    uuid id
    text name
    uuid category_id
    text slug
    text web_status
    text status
  }
  variants {
    uuid id
    uuid product_id
    text sku
    bigint price_minor
    bigint sale_price_minor
  }
  attributes {
    uuid id
    text key
    text label
    text kind
    text unit
    boolean makes_variants
    boolean show_as_filter
  }
  attribute_choices {
    uuid id
    uuid attribute_id
    text value
    text label
    text group_value
    text swatch
    integer sort
  }
  category_attributes {
    uuid category_id
    uuid attribute_id
    boolean required
    integer sort
  }
  collections {
    uuid id
    text name
    text slug
    text description
    uuid image_document_id
    text image_path
    text kind
  }
  collection_products {
    uuid collection_id
    uuid product_id
    integer sort
  }
  product_images {
    uuid id
    uuid product_id
    uuid variant_id
    uuid document_id
    text alt
    integer sort
    text public_path
  }
  related_products {
    uuid product_id
    uuid related_id
    text kind
    integer sort
  }
  documents {
    uuid id
    text kind
    text path
  }
```

## 2. Buying, receiving and paying

```mermaid
erDiagram
  suppliers ||--o{ purchase_orders : "supplier_id"
  purchase_orders ||--o{ po_lines : "purchase_order_id"
  purchase_orders ||--o{ payment_terms : "purchase_order_id"
  suppliers ||--o{ supplier_payments : "supplier_id"
  purchase_orders |o--o{ supplier_payments : "purchase_order_id"
  supplier_bills |o--o{ supplier_payments : "bill_id"
  suppliers ||--o{ shipments : "supplier_id"
  shipments ||--o{ shipment_packages : "shipment_id"
  shipments ||--o{ shipment_lines : "shipment_id"
  po_lines ||--o{ shipment_lines : "po_line_id"
  shipments ||--o{ receipts : "shipment_id"
  receipts ||--o{ receipt_lines : "receipt_id"
  shipment_lines ||--o{ receipt_lines : "shipment_line_id"
  po_lines ||--o{ receipt_lines : "po_line_id"
  suppliers ||--o{ supplier_bills : "supplier_id"
  purchase_orders ||--o{ supplier_bills : "purchase_order_id"
  suppliers ||--o{ supplier_disputes : "supplier_id"
  purchase_orders ||--o{ supplier_disputes : "purchase_order_id"
  receipt_lines |o--o{ supplier_disputes : "receipt_line_id"
  purchase_orders |o--o{ supplier_disputes : "replacement_order_id"
  supplier_credits |o--o{ supplier_disputes : "credit_id"
  suppliers ||--o{ supplier_credits : "supplier_id"
  supplier_bills ||--o{ supplier_credits : "bill_id"
  suppliers {
    uuid id
    text name
    text status
  }
  purchase_orders {
    uuid id
    text number
    text kind
    text incoterm
    bigint total_minor
  }
  po_lines {
    uuid id
    integer quantity
    integer accepted
  }
  payment_terms {
    uuid id
    uuid purchase_order_id
    integer sort
    text label
    text due_when
    date due_on
    integer percent_bp
  }
  supplier_payments {
    uuid id
    text kind
    bigint amount_minor
  }
  shipments {
    uuid id
    text number
    text status
  }
  shipment_packages {
    uuid id
    uuid shipment_id
    text kind
    text number
    text tracking_number
    integer weight_g
    integer length_mm
  }
  shipment_lines {
    uuid id
    integer quantity
  }
  receipts {
    uuid id
    text number
  }
  receipt_lines {
    uuid id
    integer accepted
    integer damaged
    integer missing
  }
  supplier_bills {
    uuid id
    text number
    bigint total_minor
  }
  supplier_disputes {
    uuid id
    text number
    text status
    uuid supplier_id
    uuid purchase_order_id
    uuid receipt_line_id
    text reason
  }
  supplier_credits {
    uuid id
    text number
    bigint amount_minor
  }
```

## 3. Cart, order and delivery

The cart itself is not a table. It stays in the customer's browser as product and quantity, and the server prices it every time.

```mermaid
erDiagram
  orders |o--o{ checkouts : "order_id"
  orders |o--o{ orders : "replaces_order_id"
  customers |o--o{ orders : "customer_id"
  orders ||--o{ order_lines : "order_id"
  variants |o--o{ order_lines : "variant_id"
  orders ||--o{ order_payments : "order_id"
  variants ||--o{ variant_stock : "variant_id"
  order_lines ||--o{ reservations : "order_line_id"
  variants ||--o{ reservations : "variant_id"
  variants ||--o{ inventory_movements : "variant_id"
  orders ||--o{ fulfillments : "order_id"
  orders ||--o{ customer_returns : "order_id"
  orders ||--o{ refunds : "order_id"
  customer_returns |o--o{ refunds : "return_id"
  checkouts {
    uuid id
    text status
    text provider
    text external_id
    text idempotency_key
    jsonb lines
    text currency
  }
  customers {
    uuid id
    text email
  }
  orders {
    uuid id
    text number
    text channel
    text payment_status
    text fulfillment_status
  }
  order_lines {
    uuid id
    text sku
    integer quantity
  }
  order_payments {
    uuid id
    uuid order_id
    text provider
    text external_id
    text kind
    text status
    text currency
  }
  variants {
    uuid id
    uuid product_id
    text sku
    bigint price_minor
    bigint sale_price_minor
  }
  variant_stock {
    integer on_hand
    integer reserved
    integer available
  }
  reservations {
    uuid id
    integer quantity
  }
  inventory_movements {
    bigint id
    text type
    integer quantity
  }
  fulfillments {
    uuid id
    text status
    text tracking_number
  }
  customer_returns {
    uuid id
    text status
  }
  refunds {
    uuid id
    text status
    bigint amount_minor
  }
```

## 4. Website pages, demo data and checks

```mermaid
erDiagram
  collections |o--o{ site_blocks : "collection_id"
  demo_batches ||--o{ demo_records : "batch_id"
  readiness_runs ||--o{ readiness_results : "run_id"
  site_pages {
    uuid id
    text slug
    text title
    text body
    text status
    uuid approved_by
    timestamptz approved_at
  }
  site_blocks {
    uuid id
    text kind
    text title
    text body
    text button_label
    text link
    uuid image_document_id
  }
  url_redirects {
    text old_path
    text new_path
    timestamptz created_at
  }
  choice_lists {
    uuid id
    text list
    text value
    text label
    integer sort
    boolean active
  }
  collections {
    uuid id
    text name
    text slug
    text description
    uuid image_document_id
    text image_path
    text kind
  }
  demo_batches {
    uuid id
    text label
    jsonb options
    text status
    jsonb counts
    uuid created_by
    timestamptz created_at
  }
  demo_records {
    uuid batch_id
    text table_name
    text record_id
  }
  readiness_runs {
    uuid id
    text kind
    timestamptz started_at
    timestamptz finished_at
    uuid created_by
  }
  readiness_results {
    uuid run_id
    text check_key
    text module
    text severity
    text outcome
    text entity_type
    text entity_id
  }
```

## New tables

### Catalog

#### `categories`

The tree of categories and subcategories. A category also decides which details a product form asks for.

| Column                | Type        | Rule                  | Meaning                                        | Standard or source                |
| --------------------- | ----------- | --------------------- | ---------------------------------------------- | --------------------------------- |
| `id`                  | uuid        | key                   | Internal ID                                    |                                   |
| `parent_id`           | uuid        | links to `categories` | Empty for a main category                      | Zoho `parent_category_id`         |
| `name`                | text        | required              | Name in English                                | Zoho `name`                       |
| `name_local`          | text        |                       | Telugu name shown under it on the website      |                                   |
| `slug`                | text        | required, unique      | Last part of the web address, such as `sarees` | Zoho `url`; Shopify `handle`      |
| `description`         | text        |                       | Text on the category page                      | Zoho `description`                |
| `image_document_id`   | uuid        | links to `documents`  | Category photo                                 |                                   |
| `image_path`          | text        |                       | Address of the public, resized copy            |                                   |
| `sku_prefix`          | text        |                       | Start of the automatic SKU, such as `SAR`      |                                   |
| `hs_code`             | text        |                       | Suggested customs code for new products        | HS code (WCO), 6 to 10 digits     |
| `shopify_category_id` | text        |                       | Same category in Shopify's list                | Shopify Standard Product Taxonomy |
| `google_category`     | text        |                       | Same category in Google's list                 | Google `google_product_category`  |
| `sort`                | int         | starts as `0`         | Order on the website                           | Zoho `sibling_order`              |
| `show_on_site`        | boolean     | starts as `true`      | Shown to customers                             | Zoho `visibility`, `show_in_menu` |
| `featured`            | boolean     | starts as `false`     | Shown on the home page                         |                                   |
| `active`              | boolean     | starts as `true`      | Can be chosen for new products                 |                                   |
| `created_at`          | timestamptz |                       | When it was added                              |                                   |

#### `attributes`

A detail a product can have, such as color, fabric or stone type.

| Column           | Type        | Rule                                                                  | Meaning                                                            | Standard or source                            |
| ---------------- | ----------- | --------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------- |
| `id`             | uuid        | key                                                                   | Internal ID                                                        |                                               |
| `key`            | text        | required, unique                                                      | Fixed technical name, such as `color`                              | Google `color`, `size`, `material`, `pattern` |
| `label`          | text        | required                                                              | Name people see                                                    | Zoho `attribute_name1`                        |
| `kind`           | text        | required, one of `choice`, `multi_choice`, `text`, `number`, `yes_no` | What kind of answer it takes                                       |                                               |
| `unit`           | text        |                                                                       | Unit for numbers, such as `cm`                                     | UN/ECE Recommendation 20                      |
| `makes_variants` | boolean     | starts as `false`                                                     | True for color and size: each choice is a variant with its own SKU | Shopify product option                        |
| `show_as_filter` | boolean     | starts as `false`                                                     | Customers can filter by it                                         |                                               |
| `show_on_site`   | boolean     | starts as `true`                                                      | Listed on the product page                                         |                                               |
| `sort`           | int         | starts as `0`                                                         | Order in forms and filters                                         |                                               |
| `active`         | boolean     | starts as `true`                                                      | Offered on new products                                            |                                               |
| `created_at`     | timestamptz |                                                                       | When it was added                                                  |                                               |

#### `attribute_choices`

The allowed answers of an attribute.

| Column         | Type    | Rule                            | Meaning                                                     | Standard or source        |
| -------------- | ------- | ------------------------------- | ----------------------------------------------------------- | ------------------------- |
| `id`           | uuid    | key                             | Internal ID                                                 |                           |
| `attribute_id` | uuid    | required, links to `attributes` | Its attribute                                               | Zoho `attributes.options` |
| `value`        | text    | required                        | Fixed technical value, such as `emerald_green`              |                           |
| `label`        | text    | required                        | Text people see                                             |                           |
| `group_value`  | text    |                                 | Wider value for filters: emerald green is found under Green |                           |
| `swatch`       | text    |                                 | Color shown beside the name                                 |                           |
| `sort`         | int     | starts as `0`                   | Order, such as S, M, L                                      |                           |
| `active`       | boolean | starts as `true`                | Offered on new products                                     |                           |

Also: `unique (attribute_id, value)`.

#### `category_attributes`

Which attributes a category asks for. A subcategory also gets those of its parent.

| Column         | Type    | Rule                            | Meaning                          | Standard or source |
| -------------- | ------- | ------------------------------- | -------------------------------- | ------------------ |
| `category_id`  | uuid    | required, links to `categories` | Category                         |                    |
| `attribute_id` | uuid    | required, links to `attributes` | Attribute                        |                    |
| `required`     | boolean | starts as `false`               | Must be filled before publishing |                    |
| `sort`         | int     | starts as `0`                   | Order in the form                |                    |

Also: `primary key (category_id, attribute_id)`.

#### `collections`

Groups for the website, such as Festive Collection. A product can be in many.

| Column              | Type        | Rule                                        | Meaning                                                                                                              | Standard or source                   |
| ------------------- | ----------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `id`                | uuid        | key                                         | Internal ID                                                                                                          |                                      |
| `name`              | text        | required                                    | Name                                                                                                                 | Shopify Collection `title`           |
| `slug`              | text        | required, unique                            | Last part of the web address                                                                                         | Shopify `handle`                     |
| `description`       | text        |                                             | Text on its page                                                                                                     |                                      |
| `image_document_id` | uuid        | links to `documents`                        | Photo                                                                                                                |                                      |
| `image_path`        | text        |                                             | Address of the public copy                                                                                           |                                      |
| `kind`              | text        | one of `manual`, `rule`, starts as `manual` | Chosen by hand, or filled by a rule                                                                                  | Shopify custom and smart collections |
| `rule`              | jsonb       |                                             | For a rule: highest price, newer than so many days, or on sale. "Gifts Under $25" and "New Arrivals" fill themselves |                                      |
| `visible_from`      | timestamptz |                                             | Start of a seasonal collection                                                                                       |                                      |
| `visible_to`        | timestamptz |                                             | End of it                                                                                                            |                                      |
| `sort`              | int         | starts as `0`                               | Order                                                                                                                |                                      |
| `show_on_site`      | boolean     | starts as `true`                            | Shown to customers                                                                                                   |                                      |
| `featured`          | boolean     | starts as `false`                           | Shown on the home page                                                                                               |                                      |
| `created_at`        | timestamptz |                                             | When it was added                                                                                                    |                                      |

#### `collection_products`

Products chosen by hand for a collection.

| Column          | Type | Rule                             | Meaning    | Standard or source |
| --------------- | ---- | -------------------------------- | ---------- | ------------------ |
| `collection_id` | uuid | required, links to `collections` | Collection |                    |
| `product_id`    | uuid | required, links to `products`    | Product    |                    |
| `sort`          | int  | starts as `0`                    | Order      |                    |

Also: `primary key (collection_id, product_id)`.

#### `product_images`

Photos of a product and their public copies.

| Column        | Type        | Rule                                   | Meaning                                            | Standard or source             |
| ------------- | ----------- | -------------------------------------- | -------------------------------------------------- | ------------------------------ |
| `id`          | uuid        | key                                    | Internal ID                                        |                                |
| `product_id`  | uuid        | required, links to `products`          | Product                                            | Shopify product media          |
| `variant_id`  | uuid        | links to `variants`                    | Set when the photo shows one color only            | Shopify variant media          |
| `document_id` | uuid        | required, unique, links to `documents` | The private original                               |                                |
| `alt`         | text        |                                        | Words for people who cannot see the photo          | WCAG 2.2, 1.1.1; Shopify `alt` |
| `sort`        | int         | starts as `0`                          | Order. The first one is the main photo             |                                |
| `public_path` | text        |                                        | Folder of the public copies, empty until published |                                |
| `width`       | int         | starts as `0`                          | Pixels                                             |                                |
| `height`      | int         | starts as `0`                          | Pixels                                             |                                |
| `created_at`  | timestamptz |                                        | When it was added                                  |                                |

#### `related_products`

Products suggested on another product's page.

| Column       | Type | Rule                                      | Meaning                        | Standard or source |
| ------------ | ---- | ----------------------------------------- | ------------------------------ | ------------------ |
| `product_id` | uuid | required, links to `products`             | Page it is shown on            |                    |
| `related_id` | uuid | required, links to `products`             | Product suggested              |                    |
| `kind`       | text | required, one of `related`, `recommended` | Similar to it, or goes with it |                    |
| `sort`       | int  | starts as `0`                             | Order                          |                    |

Also: `primary key (product_id, related_id, kind)`; `check (product_id <> related_id)`.

### Buying

#### `payment_terms`

The agreed payment schedule of one purchase, such as 50%, 25%, 25%.

| Column              | Type | Rule                                                                         | Meaning                                        | Standard or source |
| ------------------- | ---- | ---------------------------------------------------------------------------- | ---------------------------------------------- | ------------------ |
| `id`                | uuid | key                                                                          | Internal ID                                    |                    |
| `purchase_order_id` | uuid | required, links to `purchase_orders`                                         | Purchase order                                 |                    |
| `sort`              | int  | required                                                                     | Order of the payments                          |                    |
| `label`             | text | required                                                                     | Name, such as "Advance"                        |                    |
| `due_when`          | text | required, one of `confirmed`, `dispatched`, `delivered`, `inspected`, `date` | What makes it due                              |                    |
| `due_on`            | date |                                                                              | Only when due on a date                        |                    |
| `percent_bp`        | int  | required, must be between 1 and 10000                                        | Share of the order, in hundredths of a percent |                    |

Also: `unique (purchase_order_id, sort)`.

#### `shipment_packages`

Cartons, pallets and containers of an inbound shipment.

| Column            | Type | Rule                                             | Meaning                         | Standard or source                |
| ----------------- | ---- | ------------------------------------------------ | ------------------------------- | --------------------------------- |
| `id`              | uuid | key                                              | Internal ID                     |                                   |
| `shipment_id`     | uuid | required, links to `shipments`                   | Shipment                        |                                   |
| `kind`            | text | required, one of `carton`, `pallet`, `container` | What it is                      | GS1 logistic unit                 |
| `number`          | text | required                                         | Carton mark or container number | ISO 6346 for containers; GS1 SSCC |
| `tracking_number` | text |                                                  | Its own tracking number         |                                   |
| `weight_g`        | int  | starts as `0`, must be 0 or more                 | Weight in grams                 |                                   |
| `length_mm`       | int  | starts as `0`                                    | Millimetres                     |                                   |
| `width_mm`        | int  | starts as `0`                                    | Millimetres                     |                                   |
| `height_mm`       | int  | starts as `0`                                    | Millimetres                     |                                   |
| `note`            | text |                                                  | What is inside                  |                                   |

Also: `unique (shipment_id, number)`.

#### `supplier_disputes`

A problem raised with a supplier: damaged, missing or wrong goods.

| Column                 | Type        | Rule                                                                    | Meaning                                                                    | Standard or source    |
| ---------------------- | ----------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------- |
| `id`                   | uuid        | key                                                                     | Internal ID                                                                |                       |
| `number`               | text        | required, unique                                                        | Our number, such as `DSP-00001`                                            |                       |
| `status`               | text        | one of `open`, `agreed`, `refused`, `closed`, starts as `open`          | Where it stands                                                            |                       |
| `supplier_id`          | uuid        | required, links to `suppliers`                                          | Supplier                                                                   |                       |
| `purchase_order_id`    | uuid        | required, links to `purchase_orders`                                    | Purchase order                                                             |                       |
| `receipt_line_id`      | uuid        | links to `receipt_lines`                                                | The count that showed it                                                   |                       |
| `reason`               | text        | required, one of `damaged`, `missing`, `wrong_item`, `quality`, `price` | What is wrong                                                              |                       |
| `quantity`             | int         | required, must be above 0                                               | Units affected                                                             |                       |
| `amount_minor`         | bigint      | starts as `0`                                                           | Value claimed                                                              |                       |
| `currency`             | text        | required, links to `currencies`                                         | Currency                                                                   | ISO 4217              |
| `match_exception_id`   | uuid        | unique, links to `match_exceptions`                                     | The bill difference about the same units, so they are never credited twice |                       |
| `replacement_order_id` | uuid        | unique, links to `purchase_orders`                                      | The free order that brings the replacement                                 |                       |
| `credit_id`            | uuid        | links to `supplier_credits`                                             | Credit note that settled it                                                | Zoho `vendor_credits` |
| `note`                 | text        |                                                                         | Details                                                                    |                       |
| `created_by`           | uuid        |                                                                         | Who raised it                                                              |                       |
| `closed_at`            | timestamptz |                                                                         | When it ended                                                              |                       |
| `created_at`           | timestamptz |                                                                         | When it was added                                                          |                       |

### Selling

#### `checkouts`

One attempt to pay for a cart. It links the website, the payment provider and the order.

| Column            | Type        | Rule                                                         | Meaning                                                                                                              | Standard or source |
| ----------------- | ----------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `id`              | uuid        | key                                                          | Internal ID                                                                                                          |                    |
| `status`          | text        | one of `open`, `paid`, `failed`, `expired`, starts as `open` | Result so far                                                                                                        |                    |
| `provider`        | text        | required, one of `shopify`, `practice`                       | Who takes the payment                                                                                                |                    |
| `external_id`     | text        |                                                              | Their number for this cart                                                                                           | Shopify Cart `id`  |
| `idempotency_key` | text        | required, unique                                             | The same key twice does nothing, so a double click makes one checkout                                                |                    |
| `lines`           | jsonb       | required                                                     | Variant, quantity and price at that moment                                                                           |                    |
| `currency`        | text        | required                                                     | Currency                                                                                                             | ISO 4217           |
| `subtotal_minor`  | bigint      | required, must be 0 or more                                  | Items total in cents                                                                                                 |                    |
| `order_id`        | uuid        | unique, links to `orders`                                    | The order it became. At most one                                                                                     |                    |
| `error`           | text        |                                                              | Why it failed                                                                                                        |                    |
| `expires_at`      | timestamptz | required                                                     | After this the attempt closes and the customer starts again from the cart. A checkout holds no stock; the order does |                    |
| `created_at`      | timestamptz |                                                              | When it was added                                                                                                    |                    |

#### `order_payments`

Every payment event of an order as the provider reports it. No card data.

| Column         | Type        | Rule                                                                  | Meaning                                     | Standard or source                 |
| -------------- | ----------- | --------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------- |
| `id`           | uuid        | key                                                                   | Internal ID                                 |                                    |
| `order_id`     | uuid        | required, links to `orders`                                           | Order                                       |                                    |
| `provider`     | text        | required                                                              | Shopify or practice                         | Shopify OrderTransaction `gateway` |
| `external_id`  | text        | required                                                              | Their transaction number                    | Shopify `id`                       |
| `kind`         | text        | required, one of `authorization`, `capture`, `sale`, `refund`, `void` | What happened                               | Shopify OrderTransactionKind       |
| `status`       | text        | required, one of `pending`, `success`, `failure`, `error`             | Result                                      | Shopify OrderTransactionStatus     |
| `currency`     | text        | required                                                              | Currency                                    | ISO 4217                           |
| `amount_minor` | bigint      | required, must be 0 or more                                           | Amount in cents                             |                                    |
| `method`       | text        |                                                                       | Card brand or wallet, never the card number |                                    |
| `message`      | text        |                                                                       | Reason given for a failure                  |                                    |
| `processed_at` | timestamptz | required                                                              | When                                        |                                    |

Also: `unique (provider, external_id)`.

### Website

#### `site_pages`

About, FAQ, contact and policy pages.

| Column        | Type        | Rule                                          | Meaning                        | Standard or source |
| ------------- | ----------- | --------------------------------------------- | ------------------------------ | ------------------ |
| `id`          | uuid        | key                                           | Internal ID                    |                    |
| `slug`        | text        | required, unique                              | Web address, such as `returns` |                    |
| `title`       | text        | required                                      | Title                          |                    |
| `body`        | text        |                                               | Text, with simple formatting   |                    |
| `status`      | text        | one of `draft`, `approved`, starts as `draft` | Only approved text is public   |                    |
| `approved_by` | uuid        |                                               | Who approved it                |                    |
| `approved_at` | timestamptz |                                               | When                           |                    |
| `updated_at`  | timestamptz |                                               | Last change                    |                    |

#### `site_blocks`

The parts of the home page, in order.

| Column              | Type        | Rule                                                                  | Meaning                           | Standard or source |
| ------------------- | ----------- | --------------------------------------------------------------------- | --------------------------------- | ------------------ |
| `id`                | uuid        | key                                                                   | Internal ID                       |                    |
| `kind`              | text        | required, one of `hero`, `banner`, `categories`, `collection`, `text` | What kind of part                 |                    |
| `title`             | text        |                                                                       | Heading                           |                    |
| `body`              | text        |                                                                       | Short text                        |                    |
| `button_label`      | text        |                                                                       | Words on the button               |                    |
| `link`              | text        |                                                                       | Where it goes. Only our own pages |                    |
| `image_document_id` | uuid        | links to `documents`                                                  | Photo                             |                    |
| `image_path`        | text        |                                                                       | Address of the public copy        |                    |
| `collection_id`     | uuid        | links to `collections`                                                | Collection it shows               |                    |
| `sort`              | int         | starts as `0`                                                         | Order                             |                    |
| `visible_from`      | timestamptz |                                                                       | Start                             |                    |
| `visible_to`        | timestamptz |                                                                       | End                               |                    |
| `active`            | boolean     | starts as `true`                                                      | Shown                             |                    |

#### `url_redirects`

Keeps old links working when a web address changes.

| Column       | Type        | Rule     | Meaning           | Standard or source |
| ------------ | ----------- | -------- | ----------------- | ------------------ |
| `old_path`   | text        | key      | Old address       |                    |
| `new_path`   | text        | required | New address       | HTTP 308           |
| `created_at` | timestamptz |          | When it was added |                    |

### Settings

#### `choice_lists`

Editable drop-down choices that are not product attributes: return reasons, payment methods, carriers, units.

| Column   | Type    | Rule             | Meaning               | Standard or source |
| -------- | ------- | ---------------- | --------------------- | ------------------ |
| `id`     | uuid    | key              | Internal ID           |                    |
| `list`   | text    | required         | Which drop-down       |                    |
| `value`  | text    | required         | Fixed technical value |                    |
| `label`  | text    | required         | Text people see       |                    |
| `sort`   | int     | starts as `0`    | Order                 |                    |
| `active` | boolean | starts as `true` | Offered               |                    |

Also: `unique (list, value)`.

### Demo and checks

#### `demo_batches`

One run of the demo generator.

| Column       | Type        | Rule                                                   | Meaning                           | Standard or source |
| ------------ | ----------- | ------------------------------------------------------ | --------------------------------- | ------------------ |
| `id`         | uuid        | key                                                    | Internal ID                       |                    |
| `label`      | text        | required                                               | Name of the batch                 |                    |
| `options`    | jsonb       |                                                        | What was asked for                |                    |
| `status`     | text        | required, one of `running`, `ready`, `failed`, `reset` | State                             |                    |
| `counts`     | jsonb       |                                                        | How many of each record were made |                    |
| `created_by` | uuid        |                                                        | Who                               |                    |
| `created_at` | timestamptz |                                                        | When it was added                 |                    |
| `reset_at`   | timestamptz |                                                        | When it was removed               |                    |

#### `demo_records`

Marks every record a batch made, so a reset finds exactly those.

| Column       | Type | Rule                              | Meaning | Standard or source |
| ------------ | ---- | --------------------------------- | ------- | ------------------ |
| `batch_id`   | uuid | required, links to `demo_batches` | Batch   |                    |
| `table_name` | text | required                          | Table   |                    |
| `record_id`  | text | required                          | Record  |                    |

Also: `primary key (table_name, record_id)`.

#### `readiness_runs`

One run of the readiness check or a business simulation.

| Column        | Type        | Rule                                                                              | Meaning          | Standard or source |
| ------------- | ----------- | --------------------------------------------------------------------------------- | ---------------- | ------------------ |
| `id`          | uuid        | key                                                                               | Internal ID      |                    |
| `kind`        | text        | required, one of `all`, `website`, `inventory`, `orders`, `finance`, `simulation` | What was checked |                    |
| `started_at`  | timestamptz |                                                                                   | Start            |                    |
| `finished_at` | timestamptz |                                                                                   | End              |                    |
| `created_by`  | uuid        |                                                                                   | Who              |                    |

#### `readiness_results`

One line for each check in a run.

| Column        | Type | Rule                                                         | Meaning                                                        | Standard or source |
| ------------- | ---- | ------------------------------------------------------------ | -------------------------------------------------------------- | ------------------ |
| `run_id`      | uuid | required, links to `readiness_runs`                          | Run                                                            |                    |
| `check_key`   | text | required                                                     | Fixed name of the check, so a rerun compares with the last one |                    |
| `module`      | text | required                                                     | Area, such as Checkout                                         |                    |
| `severity`    | text | required, one of `blocker`, `warning`, `info`                | How serious                                                    |                    |
| `outcome`     | text | required, one of `passed`, `failed`, `blocked`, `not_tested` | Result                                                         |                    |
| `entity_type` | text |                                                              | Kind of record affected                                        |                    |
| `entity_id`   | text |                                                              | Which record                                                   |                    |
| `message`     | text | required                                                     | What is wrong and how to fix it                                |                    |
| `fix_path`    | text |                                                              | Page the Fix now button opens                                  |                    |

Also: `primary key (run_id, check_key, entity_type, entity_id)`.

## New columns on tables you have today

#### `businesses`

Your company: name, address, currency and settings. One row.

| Column    | Type    | Rule              | Meaning                                                                                                                                                 | Standard or source |
| --------- | ------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `is_demo` | boolean | starts as `false` | True only in a demo or practice database. Set by hand, never from a screen. Without it the generator, the reset and the practice checkout refuse to run |                    |

#### `products`

Products.

| Column                | Type        | Rule                                                                                   | Meaning                                                                             | Standard or source                                  |
| --------------------- | ----------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------- |
| `category_id`         | uuid        | links to `categories`                                                                  | Category. The old text field stays and is filled from it, so the API does not break | Zoho `category_id`; GS1 product category            |
| `slug`                | text        | unique                                                                                 | Web address                                                                         | Shopify `handle`                                    |
| `display_name`        | text        |                                                                                        | Name on the website, if different                                                   | GS1 product description                             |
| `short_description`   | text        |                                                                                        | One or two lines for lists                                                          |                                                     |
| `attributes`          | jsonb       |                                                                                        | Details shared by all variants: fabric, occasion, fiber content                     | Google `material`, `pattern`, `gender`, `age_group` |
| `care_instructions`   | text        |                                                                                        | How to wash or keep it                                                              | FTC care labeling                                   |
| `tags`                | text[]      |                                                                                        | Free words for your own use                                                         | Shopify `tags`                                      |
| `search_keywords`     | text[]      |                                                                                        | Extra words customers may type                                                      |                                                     |
| `unit`                | text        | starts as `piece`                                                                      | Sold by: piece, pair, set                                                           | Zoho `unit`; UN/ECE Rec. 20                         |
| `length_mm`           | int         | starts as `0`                                                                          | Packed length                                                                       |                                                     |
| `width_mm`            | int         | starts as `0`                                                                          | Packed width                                                                        |                                                     |
| `height_mm`           | int         | starts as `0`                                                                          | Packed height                                                                       |                                                     |
| `video_url`           | text        |                                                                                        | Product video link                                                                  |                                                     |
| `web_status`          | text        | one of `draft`, `in_review`, `approved`, `published`, `unpublished`, starts as `draft` | Website state. Archived stays in the existing `status`                              | Shopify product `status` and publication            |
| `publish_at`          | timestamptz |                                                                                        | Planned publishing time                                                             | Shopify `publishDate`                               |
| `published_at`        | timestamptz |                                                                                        | First published. Drives New Arrivals                                                |                                                     |
| `approved_by`         | uuid        |                                                                                        | Who approved it                                                                     |                                                     |
| `approved_at`         | timestamptz |                                                                                        | When                                                                                |                                                     |
| `featured`            | boolean     | starts as `false`                                                                      | Shown first                                                                         |                                                     |
| `badge`               | text        |                                                                                        | Short label, such as "Festive"                                                      |                                                     |
| `web_sort`            | int         | starts as `0`                                                                          | Order on the website                                                                |                                                     |
| `meta_title`          | text        |                                                                                        | Title for search engines                                                            | Shopify `seo.title`                                 |
| `meta_description`    | text        |                                                                                        | Text for search engines                                                             | Shopify `seo.description`                           |
| `sold_out`            | text        | one of `default`, `show`, `hide`, starts as `default`                                  | Keep it visible as Sold out, hide it, or follow Settings                            |                                                     |
| `default_supplier_id` | uuid        | links to `suppliers`                                                                   | Preferred supplier for reordering                                                   | Zoho `vendor_id`                                    |

#### `variants`

The exact item sold, with its own SKU, such as one color.

| Column                 | Type        | Rule                             | Meaning                                                                            | Standard or source                                         |
| ---------------------- | ----------- | -------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `sale_price_minor`     | bigint      | must be above 0                  | Promotional price. While it runs, the regular `price_minor` is shown crossed out   | Google `sale_price`; Shopify `price` with `compareAtPrice` |
| `sale_from`            | timestamptz |                                  | Promotion start                                                                    | Google `sale_price_effective_date`                         |
| `sale_to`              | timestamptz |                                  | Promotion end                                                                      |                                                            |
| `min_price_minor`      | bigint      | must be above 0                  | Lowest price allowed without a written reason                                      |                                                            |
| `packaging_cost_minor` | bigint      | starts as `0`, must be 0 or more | Packing material per unit                                                          |                                                            |
| `safety_stock`         | int         | starts as `0`, must be 0 or more | Units kept back from the website and from Shopify. You can still use them yourself |                                                            |

#### `price_history`

Every selling price and the cost behind it.

| Column   | Type | Rule | Meaning                                             | Standard or source |
| -------- | ---- | ---- | --------------------------------------------------- | ------------------ |
| `reason` | text |      | Why the price was changed, needed below the minimum |                    |

#### `purchase_orders`

Purchase orders.

| Column      | Type   | Rule                                                       | Meaning                                                                         | Standard or source                 |
| ----------- | ------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------- |
| `kind`      | text   | one of `order`, `direct`, `replacement`, starts as `order` | A normal order, a quick purchase in a shop, or free goods that settle a dispute |                                    |
| `tax_minor` | bigint | starts as `0`, must be 0 or more                           | Tax on the bill, such as GST. Added to the cost of the goods                    |                                    |
| `incoterm`  | text   |                                                            | Who pays freight and insurance. It warns when freight could be counted twice    | Incoterms 2020: EXW, FOB, CIF, DDP |

#### `orders`

Customer orders from every channel.

| Column                | Type        | Rule   | Meaning                                                              | Standard or source     |
| --------------------- | ----------- | ------ | -------------------------------------------------------------------- | ---------------------- |
| `billing_address`     | jsonb       |        | Billing address, when the provider gives one                         |                        |
| `shipping_method`     | text        |        | Shipping option the customer chose                                   | Zoho `delivery_method` |
| `tracking_token_hash` | text        | unique | Lets a guest open the order from a private link. Only a hash is kept |                        |
| `cancel_requested_at` | timestamptz |        | The customer asked to cancel                                         |                        |
| `cancel_reason`       | text        |        | Why                                                                  |                        |

#### `order_lines`

Products in an order, with the name and price at that time.

| Column    | Type  | Rule | Meaning                  | Standard or source          |
| --------- | ----- | ---- | ------------------------ | --------------------------- |
| `options` | jsonb |      | Color and size as bought | Shopify line `variantTitle` |

#### `fulfillments`

Parcels to customers.

| Column             | Type | Rule                             | Meaning                                       | Standard or source |
| ------------------ | ---- | -------------------------------- | --------------------------------------------- | ------------------ |
| `weight_g`         | int  | starts as `0`, must be 0 or more | Weight of the packed parcel                   |                    |
| `delivery_problem` | text |                                  | Why a delivery failed. Empty when all is well |                    |

#### `customer_returns`

Customer returns.

| Column         | Type | Rule                                                     | Meaning          | Standard or source |
| -------------- | ---- | -------------------------------------------------------- | ---------------- | ------------------ |
| `requested_by` | text | one of `staff`, `customer`, `shopify`, starts as `staff` | Who asked for it |                    |

`orders.channel` also gets one more allowed value, `practice`, for orders from the practice checkout.

## What I compared with the standards

| Subject          | Standard or product                                                                                     | What we take                                                                                              | What we leave out, and why                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Product          | Zoho Inventory item and item group                                                                      | SKU, UPC/EAN barcode, unit, brand, HS code, purchase and selling price, preferred supplier, reorder level | ISBN, manufacturer part number: not used for clothing and jewellery          |
| Variants         | Zoho item group attributes, Shopify options                                                             | Color and size as options, one SKU for each variant                                                       | More than three options on one product: Shopify allows three                 |
| Category         | Zoho category, [Google and Shopify category lists](https://support.google.com/merchants/answer/7052112) | Parent, order, visibility, matching category at Google and Shopify                                        |                                                                              |
| Product facts    | [GS1 core attributes](https://gs1.org/services/gdsn/global-data-model)                                  | Barcode, brand, description, photo, category, country of origin                                           | GS1 membership numbers: you need them only for marketplaces or retail stores |
| Clothing details | [Google Merchant Center](https://support.google.com/merchants/answer/7052112)                           | Color, size, material, pattern, gender, age group                                                         |                                                                              |
| Clothing labels  | [FTC textile rules](https://www.ftc.gov/business-guidance/industry/clothing-and-textiles)               | Fiber content, country of origin, care                                                                    |                                                                              |
| Purchase order   | Zoho purchase order, Incoterms 2020                                                                     | Currency, rate, delivery date, lines with received count, terms                                           |                                                                              |
| Receiving        | Zoho purchase receive                                                                                   | In transit, received, billed or not                                                                       |                                                                              |
| Full cost        | Zoho landed cost                                                                                        | Share by quantity, weight or value: the app already does it                                               |                                                                              |
| Reordering       | Zoho replenishment                                                                                      | Reorder level, reorder quantity, preferred supplier: already there                                        | Highest stock level and order multiples: add when you need them              |
| Customer order   | Shopify order and transactions                                                                          | Payment, delivery and return status kept apart: already there                                             |                                                                              |
| Codes            | ISO 4217, ISO 3166-1, HS, UN/ECE Rec. 20, ISO 6346                                                      | Currency, country, customs, unit, container number                                                        |                                                                              |

Fields Zoho has and I suggest leaving for later: stock counts with a counting status, picking lists as records, assemblies and bundles, serial numbers, price lists per customer.
