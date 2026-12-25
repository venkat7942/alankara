# Data dictionary and ER diagrams

The database has 65 tables today. This plan adds 28 tables and 51 columns, and removes nothing. The full list of today's tables is in [Tables you have today](05-existing-tables.md).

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
  fields ||--o{ field_choices : "field_id"
  categories ||--o{ category_fields : "category_id"
  fields ||--o{ category_fields : "field_id"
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
  fields {
    uuid id
    text entity
    text key
    text label
    text help
    text kind
    text unit
  }
  field_choices {
    uuid id
    uuid field_id
    text value
    text label
    text group_value
    text swatch
    integer sort
  }
  category_fields {
    uuid category_id
    uuid field_id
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
  publications {
    uuid id
    text entity_type
    text entity_id
    integer version
    jsonb data
    boolean live
    text note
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
  supplier_credits ||--o{ supplier_credit_uses : "credit_id"
  supplier_bills |o--o{ supplier_credit_uses : "bill_id"
  po_lines ||--o{ supplier_disputes : "po_line_id"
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
  orders ||--o{ order_links : "order_id"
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
  order_links {
    uuid id
    uuid order_id
    text token_hash
    timestamptz expires_at
    timestamptz created_at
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
  demo_batches ||--o{ demo_records : "batch_id"
  readiness_runs ||--o{ readiness_results : "run_id"
  site_content {
    text key
    text kind
    text title
    jsonb draft
    integer sort
    timestamptz updated_at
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
  status_labels {
    text entity
    text status
    text label
    text tone
  }
  layouts {
    text entity
    text kind
    jsonb config
    timestamptz updated_at
  }
  drafts {
    uuid id
    uuid user_id
    text kind
    text title
    integer step
    jsonb data
    uuid result_id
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

## 5. Assistant

```mermaid
erDiagram
  assistant_conversations ||--o{ assistant_messages : "conversation_id"
  assistant_conversations |o--o{ assistant_actions : "conversation_id"
  assistant_conversations {
    uuid id
    uuid user_id
    text title
    timestamptz created_at
    timestamptz updated_at
  }
  assistant_messages {
    uuid id
    uuid conversation_id
    text role
    jsonb parts
    jsonb turns
    jsonb context
  }
  assistant_requests {
    bigint id
    timestamptz at
    text place
    text outcome
    integer input_tokens
    integer output_tokens
  }
  assistant_actions {
    uuid id
    uuid conversation_id
    uuid user_id
    text action
    text level
    jsonb input
    text fingerprint
  }
```

## New tables

### Catalog

#### `categories`

The tree of categories and subcategories. A category also decides which details a product form asks for.

| Column                | Type        | Rule                  | Meaning                                             | Standard or source                |
| --------------------- | ----------- | --------------------- | --------------------------------------------------- | --------------------------------- |
| `id`                  | uuid        | key                   | Internal ID                                         |                                   |
| `parent_id`           | uuid        | links to `categories` | Empty for a main category                           | Zoho `parent_category_id`         |
| `name`                | text        | required              | Name in English                                     | Zoho `name`                       |
| `name_local`          | text        |                       | Telugu name shown under it on the website           |                                   |
| `slug`                | text        | required, unique      | Last part of the web address, such as `sarees`      | Zoho `url`; Shopify `handle`      |
| `description`         | text        |                       | Text on the category page                           | Zoho `description`                |
| `image_document_id`   | uuid        | links to `documents`  | Category photo                                      |                                   |
| `image_path`          | text        |                       | Address of the public, resized copy                 |                                   |
| `sku_prefix`          | text        |                       | Start of the automatic SKU, such as `SAR`           |                                   |
| `hs_code`             | text        |                       | Suggested customs code for new products             | HS code (WCO), 6 to 10 digits     |
| `shopify_category_id` | text        |                       | Same category in Shopify's list                     | Shopify Standard Product Taxonomy |
| `google_category`     | text        |                       | Same category in Google's list                      | Google `google_product_category`  |
| `sort`                | int         | starts as `0`         | Order on the website. Part of the published version | Zoho `sibling_order`              |
| `show_on_site`        | boolean     | starts as `true`      | Shown to customers                                  | Zoho `visibility`, `show_in_menu` |
| `featured`            | boolean     | starts as `false`     | Shown on the home page                              |                                   |
| `active`              | boolean     | starts as `true`      | Can be chosen for new products                      |                                   |
| `created_at`          | timestamptz |                       | When it was added                                   |                                   |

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

### Setup

#### `fields`

Every configurable detail: of products, suppliers, purchases and shipments. You add and change them in Settings, Configurations.

| Column           | Type        | Rule                                                                                       | Meaning                                                                            | Standard or source                            |
| ---------------- | ----------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | --------------------------------------------- |
| `id`             | uuid        | key                                                                                        | Internal ID                                                                        |                                               |
| `entity`         | text        | required, one of `product`, `supplier`, `purchase_order`, `shipment`                       | Which kind of record it belongs to                                                 |                                               |
| `key`            | text        | required                                                                                   | Fixed technical name, such as `color`. Never changes, so old records stay readable | Google `color`, `size`, `material`, `pattern` |
| `label`          | text        | required                                                                                   | Name people see                                                                    | Zoho `attribute_name1`                        |
| `help`           | text        |                                                                                            | Short help under the field                                                         |                                               |
| `kind`           | text        | required, one of `choice`, `multi_choice`, `text`, `long_text`, `number`, `date`, `yes_no` | What kind of answer it takes                                                       |                                               |
| `unit`           | text        |                                                                                            | Unit for numbers, such as `cm`                                                     | UN/ECE Recommendation 20                      |
| `required`       | boolean     | starts as `false`                                                                          | Must be filled. For products: before publishing                                    |                                               |
| `default_value`  | jsonb       |                                                                                            | Filled in for new records                                                          |                                               |
| `makes_variants` | boolean     | starts as `false`                                                                          | Products only. True for color and size: each choice is a variant with its own SKU  | Shopify product option                        |
| `all_categories` | boolean     | starts as `false`                                                                          | Products only. Asked for in every category, without a line in `category_fields`    |                                               |
| `show_if`        | jsonb       |                                                                                            | Shown only when another field has one of the given answers                         |                                               |
| `show_as_filter` | boolean     | starts as `false`                                                                          | Customers can filter by it                                                         |                                               |
| `show_on_site`   | boolean     | starts as `true`                                                                           | Listed on the product page                                                         |                                               |
| `show_in_list`   | boolean     | starts as `false`                                                                          | A column in the admin list                                                         |                                               |
| `section`        | text        | starts as `Details`                                                                        | Heading it stands under in the form                                                |                                               |
| `sort`           | int         | starts as `0`                                                                              | Order in forms and filters                                                         |                                               |
| `active`         | boolean     | starts as `true`                                                                           | Offered on new records. Switching it off keeps old answers                         |                                               |
| `created_at`     | timestamptz |                                                                                            | When it was added                                                                  |                                               |

Also: `unique (entity, key)`.

#### `field_choices`

The allowed answers of a choice field.

| Column        | Type    | Rule                        | Meaning                                                     | Standard or source        |
| ------------- | ------- | --------------------------- | ----------------------------------------------------------- | ------------------------- |
| `id`          | uuid    | key                         | Internal ID                                                 |                           |
| `field_id`    | uuid    | required, links to `fields` | Its field                                                   | Zoho `attributes.options` |
| `value`       | text    | required                    | Fixed technical value, such as `emerald_green`              |                           |
| `label`       | text    | required                    | Text people see                                             |                           |
| `group_value` | text    |                             | Wider value for filters: emerald green is found under Green |                           |
| `swatch`      | text    |                             | Color shown beside the name                                 |                           |
| `sort`        | int     | starts as `0`               | Order, such as S, M, L                                      |                           |
| `active`      | boolean | starts as `true`            | Offered on new records. Switching it off keeps old answers  |                           |

Also: `unique (field_id, value)`.

#### `category_fields`

Which product fields a category asks for. A subcategory also gets those of its parent.

| Column        | Type    | Rule                            | Meaning                                           | Standard or source |
| ------------- | ------- | ------------------------------- | ------------------------------------------------- | ------------------ |
| `category_id` | uuid    | required, links to `categories` | Category                                          |                    |
| `field_id`    | uuid    | required, links to `fields`     | Field                                             |                    |
| `required`    | boolean | starts as `false`               | Must be filled before publishing in this category |                    |
| `sort`        | int     | starts as `0`                   | Order in the form                                 |                    |

Also: `primary key (category_id, field_id)`.

#### `status_labels`

Your words and colors for a status. The status itself and its rules stay in the program.

| Column   | Type | Rule                                                              | Meaning         | Standard or source |
| -------- | ---- | ----------------------------------------------------------------- | --------------- | ------------------ |
| `entity` | text | required                                                          | Kind of record  |                    |
| `status` | text | required                                                          | Fixed status    |                    |
| `label`  | text | required                                                          | Text people see |                    |
| `tone`   | text | one of `plain`, `wait`, `move`, `done`, `stop`, starts as `plain` | Color family    |                    |

Also: `primary key (entity, status)`.

#### `layouts`

How a form, a list or the related lists of a record are arranged.

| Column       | Type        | Rule                                                                 | Meaning                                                   | Standard or source |
| ------------ | ----------- | -------------------------------------------------------------------- | --------------------------------------------------------- | ------------------ |
| `entity`     | text        | required, one of `product`, `supplier`, `purchase_order`, `shipment` | Kind of record                                            |                    |
| `kind`       | text        | required, one of `form`, `list`, `related`                           | What it arranges                                          |                    |
| `config`     | jsonb       | required                                                             | Sections, columns or lists in order, and which are hidden |                    |
| `updated_at` | timestamptz |                                                                      | Last change                                               |                    |

Also: `primary key (entity, kind)`.

#### `drafts`

Unfinished step-by-step forms, so closing the browser loses nothing.

| Column       | Type        | Rule                                                                        | Meaning                                      | Standard or source |
| ------------ | ----------- | --------------------------------------------------------------------------- | -------------------------------------------- | ------------------ |
| `id`         | uuid        | key                                                                         | Internal ID                                  |                    |
| `user_id`    | uuid        | required                                                                    | Whose it is                                  |                    |
| `kind`       | text        | required, one of `quick_purchase`, `supplier`, `purchase_order`, `shipment` | Which form. A new product is its own draft   |                    |
| `title`      | text        |                                                                             | Shown under Continue where you left off      |                    |
| `step`       | int         | starts as `1`                                                               | Step to return to                            |                    |
| `data`       | jsonb       |                                                                             | What was typed so far                        |                    |
| `result_id`  | uuid        |                                                                             | The record it became. Empty while unfinished |                    |
| `created_at` | timestamptz |                                                                             | When it was added                            |                    |
| `updated_at` | timestamptz |                                                                             | Last change                                  |                    |

### Website

#### `publications`

What customers see now, and every earlier version. Editing changes the draft; Publish Changes adds a version here.

| Column         | Type        | Rule                               | Meaning                                                                       | Standard or source |
| -------------- | ----------- | ---------------------------------- | ----------------------------------------------------------------------------- | ------------------ |
| `id`           | uuid        | key                                | Internal ID                                                                   |                    |
| `entity_type`  | text        | required, one of `product`, `site` | Product or website content                                                    |                    |
| `entity_id`    | text        | required                           | Which one                                                                     |                    |
| `version`      | int         | required, must be above 0          | 1, 2, 3                                                                       |                    |
| `data`         | jsonb       | required                           | The public content at that moment. Never a cost, a supplier or a private file |                    |
| `live`         | boolean     | starts as `true`                   | The one customers see. At most one                                            |                    |
| `note`         | text        |                                    | Why, or which version was restored                                            |                    |
| `published_by` | uuid        |                                    | Who                                                                           |                    |
| `published_at` | timestamptz |                                    | When                                                                          |                    |

Also: `unique (entity_type, entity_id, version)`.

#### `site_content`

The draft of every part of the website you manage: home sections, announcement, navigation, footer, About, FAQ and policies.

| Column       | Type        | Rule                                                                               | Meaning                                           | Standard or source |
| ------------ | ----------- | ---------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------ |
| `key`        | text        | key                                                                                | Part, such as `home`, `announcement` or `returns` |                    |
| `kind`       | text        | required, one of `home`, `announcement`, `navigation`, `footer`, `filters`, `page` | What kind of part                                 |                    |
| `title`      | text        |                                                                                    | Name in the Website Manager                       |                    |
| `draft`      | jsonb       |                                                                                    | Your edits. Customers never see this              |                    |
| `sort`       | int         | starts as `0`                                                                      | Order                                             |                    |
| `updated_at` | timestamptz |                                                                                    | Last edit                                         |                    |

#### `url_redirects`

Keeps old links working when a web address changes.

| Column       | Type        | Rule     | Meaning           | Standard or source |
| ------------ | ----------- | -------- | ----------------- | ------------------ |
| `old_path`   | text        | key      | Old address       |                    |
| `new_path`   | text        | required | New address       | HTTP 308           |
| `created_at` | timestamptz |          | When it was added |                    |

### Selling

#### `order_links`

Private links that let a guest open one order. A guest who lost the link asks for a new one by email.

| Column       | Type        | Rule                        | Meaning                        | Standard or source |
| ------------ | ----------- | --------------------------- | ------------------------------ | ------------------ |
| `id`         | uuid        | key                         | Internal ID                    |                    |
| `order_id`   | uuid        | required, links to `orders` | Order                          |                    |
| `token_hash` | text        | required, unique            | Only a hash is kept            |                    |
| `expires_at` | timestamptz | required                    | After this the link is refused |                    |
| `created_at` | timestamptz |                             | When it was added              |                    |

#### `checkouts`

One attempt to pay for a cart. It links the website, the payment provider and the order.

| Column            | Type        | Rule                                                         | Meaning                                                                                                              | Standard or source         |
| ----------------- | ----------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `id`              | uuid        | key                                                          | Internal ID                                                                                                          |                            |
| `status`          | text        | one of `open`, `paid`, `failed`, `expired`, starts as `open` | Result so far                                                                                                        |                            |
| `provider`        | text        | required, one of `shopify`, `practice`                       | Who takes the payment                                                                                                |                            |
| `external_id`     | text        |                                                              | Their number for this cart                                                                                           | Shopify Cart `id`          |
| `url`             | text        |                                                              | Where the customer pays                                                                                              | Shopify Cart `checkoutUrl` |
| `idempotency_key` | text        | required, unique                                             | The same key twice does nothing, so a double click makes one checkout                                                |                            |
| `lines`           | jsonb       | required                                                     | Variant, quantity and price at that moment                                                                           |                            |
| `currency`        | text        | required                                                     | Currency                                                                                                             | ISO 4217                   |
| `subtotal_minor`  | bigint      | required, must be 0 or more                                  | Items total in cents                                                                                                 |                            |
| `order_id`        | uuid        | unique, links to `orders`                                    | The order it became. At most one                                                                                     |                            |
| `error`           | text        |                                                              | Why it failed                                                                                                        |                            |
| `expires_at`      | timestamptz | required                                                     | After this the attempt closes and the customer starts again from the cart. A checkout holds no stock; the order does |                            |
| `created_at`      | timestamptz |                                                              | When it was added                                                                                                    |                            |

#### `visitor_requests`

Counts how often one visitor, or one email address, asked for something in an hour, so nobody can try order numbers or fill the shop with checkouts. Rows older than two days are deleted.

| Column   | Type        | Rule                  | Meaning                                                  | Standard or source |
| -------- | ----------- | --------------------- | -------------------------------------------------------- | ------------------ |
| `bucket` | text        | key, with `hour`      | What was asked and a hash of who asked. No plain address |                    |
| `hour`   | timestamptz | key, with `bucket`    | The hour that is counted                                 |                    |
| `count`  | integer     | required, starts at 1 | Requests in that hour                                    |                    |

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

### Assistant

#### `assistant_conversations`

One conversation with the assistant.

| Column       | Type        | Rule     | Meaning                              | Standard or source |
| ------------ | ----------- | -------- | ------------------------------------ | ------------------ |
| `id`         | uuid        | key      | Internal ID                          |                    |
| `user_id`    | uuid        | required | Whose it is. Nobody else can read it |                    |
| `title`      | text        |          | First words of it                    |                    |
| `created_at` | timestamptz |          | When it was added                    |                    |
| `updated_at` | timestamptz |          | Last message                         |                    |

#### `assistant_messages`

What was said.

| Column            | Type        | Rule                                         | Meaning                                                        | Standard or source |
| ----------------- | ----------- | -------------------------------------------- | -------------------------------------------------------------- | ------------------ |
| `id`              | uuid        | key                                          | Internal ID                                                    |                    |
| `conversation_id` | uuid        | required, links to `assistant_conversations` | Conversation                                                   |                    |
| `role`            | text        | required, one of `user`, `assistant`         | Who spoke                                                      |                    |
| `parts`           | jsonb       | starts as `[]`                               | Text and the fixed kinds of card it may show                   |                    |
| `seq`             | bigint      | counted up                                   | Order of the messages                                          |                    |
| `turns`           | jsonb       | starts as `[]`                               | What the model is told about this message in the next question |                    |
| `context`         | jsonb       |                                              | Page and record open at that moment                            |                    |
| `created_at`      | timestamptz |                                              | When it was added                                              |                    |

#### `assistant_actions`

Every action the assistant proposed or ran.

| Column            | Type        | Rule                                                                  | Meaning                                                                             | Standard or source |
| ----------------- | ----------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------ |
| `id`              | uuid        | key                                                                   | Internal ID                                                                         |                    |
| `conversation_id` | uuid        | links to `assistant_conversations`                                    | Conversation. Kept when the conversation is deleted                                 |                    |
| `user_id`         | uuid        | required                                                              | Who                                                                                 |                    |
| `action`          | text        | required                                                              | Name in the action list                                                             |                    |
| `level`           | text        | required, one of `read`, `draft`, `change`, `high`                    | How much confirmation it needs                                                      |                    |
| `input`           | jsonb       |                                                                       | The exact values shown for confirmation. Emptied when the conversation is deleted   |                    |
| `card`            | jsonb       |                                                                       | The card that showed them. Emptied when the conversation is deleted                 |                    |
| `draft_id`        | uuid        |                                                                       | The unfinished form it came from                                                    |                    |
| `fingerprint`     | text        |                                                                       | Of the values and the record version. If either changed, it must be confirmed again |                    |
| `status`          | text        | required, one of `proposed`, `running`, `done`, `failed`, `cancelled` | State. It leaves `proposed` once, so it cannot run twice                            |                    |
| `entity_type`     | text        |                                                                       | Record it touched                                                                   |                    |
| `entity_id`       | text        |                                                                       | Record it touched                                                                   |                    |
| `error_category`  | text        |                                                                       | Kind of failure                                                                     |                    |
| `created_at`      | timestamptz |                                                                       | When it was added                                                                   |                    |
| `confirmed_at`    | timestamptz |                                                                       | When you confirmed                                                                  |                    |
| `finished_at`     | timestamptz |                                                                       | End                                                                                 |                    |

#### `assistant_requests`

One question and what it cost, without a word of it.

| Column           | Type        | Rule                                                                 | Meaning                                  | Standard or source |
| ---------------- | ----------- | -------------------------------------------------------------------- | ---------------------------------------- | ------------------ |
| `id`             | bigint      | key                                                                  | Internal ID                              |                    |
| `at`             | timestamptz |                                                                      | When                                     |                    |
| `user_id`        | uuid        |                                                                      | Who. Empty for a visitor of the website  |                    |
| `place`          | text        | required, one of `admin`, `website`                                  | Which assistant                          |                    |
| `outcome`        | text        | required, one of `answered`, `stopped`, `failed`, `refused`, `limit` | How it ended                             |                    |
| `error_category` | text        |                                                                      | Kind of failure                          |                    |
| `actions`        | int         | starts as `0`                                                        | How many actions ran                     |                    |
| `input_tokens`   | int         | starts as `0`, never negative                                        | For the usage page and the monthly limit |                    |
| `output_tokens`  | int         | starts as `0`, never negative                                        | For the usage page and the monthly limit |                    |
| `ms`             | int         | starts as `0`                                                        | How long it took                         |                    |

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

Cartons, bags, pallets and containers of an inbound shipment.

| Column            | Type | Rule                                                    | Meaning                         | Standard or source                |
| ----------------- | ---- | ------------------------------------------------------- | ------------------------------- | --------------------------------- |
| `id`              | uuid | key                                                     | Internal ID                     |                                   |
| `shipment_id`     | uuid | required, links to `shipments`                          | Shipment                        |                                   |
| `kind`            | text | required, one of `carton`, `pallet`, `container`, `bag` | What it is                      | GS1 logistic unit                 |
| `number`          | text | required                                                | Carton mark or container number | ISO 6346 for containers; GS1 SSCC |
| `tracking_number` | text |                                                         | Its own tracking number         |                                   |
| `weight_g`        | int  | starts as `0`, must be 0 or more                        | Weight in grams                 |                                   |
| `length_mm`       | int  | starts as `0`                                           | Millimetres                     |                                   |
| `width_mm`        | int  | starts as `0`                                           | Millimetres                     |                                   |
| `height_mm`       | int  | starts as `0`                                           | Millimetres                     |                                   |
| `note`            | text |                                                         | What is inside                  |                                   |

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
| `po_line_id`           | uuid        | required, links to `po_lines`                                           | The product it is about                                                    |                       |
| `receipt_line_id`      | uuid        | links to `receipt_lines`                                                | The count that showed it                                                   |                       |
| `reason`               | text        | required, one of `damaged`, `missing`, `wrong_item`, `quality`, `price` | What is wrong                                                              |                       |
| `quantity`             | int         | required, must be above 0                                               | Units affected                                                             |                       |
| `amount_minor`         | bigint      | starts as `0`                                                           | Value claimed                                                              |                       |
| `currency`             | text        | required, links to `currencies`                                         | Currency                                                                   | ISO 4217              |
| `outcome`              | text        | one of empty, `credit`, `replacement`, `not_billed`                     | How it was settled                                                         |                       |
| `match_exception_id`   | uuid        | links to `match_exceptions`                                             | The bill difference about the same units, so they are never credited twice |                       |
| `replacement_order_id` | uuid        | unique, links to `purchase_orders`                                      | The free order that brings the replacement                                 |                       |
| `credit_id`            | uuid        | links to `supplier_credits`                                             | Credit note that settled it                                                | Zoho `vendor_credits` |
| `note`                 | text        |                                                                         | Details                                                                    |                       |
| `answer`               | text        |                                                                         | What the supplier answered                                                 |                       |
| `created_by`           | uuid        |                                                                         | Who raised it                                                              |                       |
| `closed_at`            | timestamptz |                                                                         | When it ended                                                              |                       |
| `created_at`           | timestamptz |                                                                         | When it was added                                                          |                       |

#### `supplier_credit_uses`

Where an approved credit went: to its own bill, to a later bill, or back to you as money. What is left can still be used.

| Column            | Type        | Rule                                  | Meaning                                             | Standard or source |
| ----------------- | ----------- | ------------------------------------- | --------------------------------------------------- | ------------------ |
| `id`              | uuid        | key                                   | Internal ID                                         |                    |
| `credit_id`       | uuid        | required, links to `supplier_credits` | The credit                                          |                    |
| `bill_id`         | uuid        | links to `supplier_bills`             | The bill it lowered. Empty when the money came back |                    |
| `amount_minor`    | bigint      | required, must be above 0             | Amount used                                         |                    |
| `reference`       | text        | required when there is no bill        | Bank reference of the money received                |                    |
| `used_on`         | date        | starts as today                       | When                                                |                    |
| `idempotency_key` | text        | unique                                | Stops the same entry from being saved twice         |                    |
| `created_by`      | uuid        |                                       | Who wrote it down                                   |                    |
| `created_at`      | timestamptz |                                       | When it was added                                   |                    |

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

One run of the demo generator, or the records of one simulation.

| Column          | Type        | Rule                                                   | Meaning                                                             | Standard or source |
| --------------- | ----------- | ------------------------------------------------------ | ------------------------------------------------------------------- | ------------------ |
| `id`            | uuid        | key                                                    | Internal ID. The page chooses it, so a double click makes one batch |                    |
| `kind`          | text        | required, one of `catalog`, `simulation`               | What made it                                                        |                    |
| `label`         | text        | required                                               | Name of the batch                                                   |                    |
| `options`       | jsonb       |                                                        | What was asked for                                                  |                    |
| `status`        | text        | required, one of `running`, `ready`, `failed`, `reset` | State                                                               |                    |
| `done`, `total` | int         | start as `0`                                           | Progress. The work is done in short pieces                          |                    |
| `state`         | jsonb       |                                                        | What later pieces need from earlier ones                            |                    |
| `error`         | text        |                                                        | Why it stopped                                                      |                    |
| `locked_until`  | timestamptz |                                                        | One request at a time works on it                                   |                    |
| `counts`        | jsonb       |                                                        | How many of each record were made                                   |                    |
| `created_by`    | uuid        |                                                        | Who                                                                 |                    |
| `created_at`    | timestamptz |                                                        | When it was added                                                   |                    |
| `reset_at`      | timestamptz |                                                        | When it was removed                                                 |                    |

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

| Column        | Type        | Rule                                                                              | Meaning                                                                        | Standard or source |
| ------------- | ----------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------ |
| `id`          | uuid        | key                                                                               | Internal ID                                                                    |                    |
| `kind`        | text        | required, one of `all`, `website`, `inventory`, `orders`, `finance`, `simulation` | What was checked                                                               |                    |
| `batch_id`    | uuid        | links to `demo_batches`                                                           | The sample records a simulation made. Empty for a check, which changes nothing |                    |
| `started_at`  | timestamptz |                                                                                   | Start                                                                          |                    |
| `finished_at` | timestamptz |                                                                                   | End                                                                            |                    |
| `created_by`  | uuid        |                                                                                   | Who                                                                            |                    |

#### `readiness_results`

One line for each check in a run.

| Column        | Type  | Rule                                                         | Meaning                                                          | Standard or source |
| ------------- | ----- | ------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------ |
| `run_id`      | uuid  | required, links to `readiness_runs`                          | Run                                                              |                    |
| `check_key`   | text  | required                                                     | Fixed name of the check, so a rerun compares with the last one   |                    |
| `module`      | text  | required                                                     | Area, such as Checkout                                           |                    |
| `title`       | text  | required                                                     | What was checked, in words                                       |                    |
| `severity`    | text  | required, one of `blocker`, `warning`, `info`                | How serious                                                      |                    |
| `outcome`     | text  | required, one of `passed`, `failed`, `blocked`, `not_tested` | Result                                                           |                    |
| `entity_type` | text  |                                                              | Kind of record affected                                          |                    |
| `entity_id`   | text  |                                                              | Which record                                                     |                    |
| `entity_name` | text  |                                                              | Its name, such as the size of a product                          |                    |
| `message`     | text  | required                                                     | What is wrong                                                    |                    |
| `resolution`  | text  |                                                              | How to fix it                                                    |                    |
| `role`        | text  |                                                              | Who can fix it                                                   |                    |
| `fix_path`    | text  |                                                              | Page the Fix now button opens                                    |                    |
| `evidence`    | jsonb |                                                              | For a scenario: who, where, what was entered, expected and found |                    |

Also: `primary key (run_id, check_key, entity_type, entity_id, entity_name)`.

## New columns on tables you have today

#### `businesses`

Your company: name, address, currency and settings. One row.

| Column    | Type    | Rule              | Meaning                                                                                                                                                 | Standard or source |
| --------- | ------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `is_demo` | boolean | starts as `false` | True only in a demo or practice database. Set by hand, never from a screen. Without it the generator, the reset and the practice checkout refuse to run |                    |

#### `products`

Products.

| Column                | Type        | Rule                                                          | Meaning                                                                                                                         | Standard or source                                  |
| --------------------- | ----------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `code`                | text        | unique                                                        | Our own product number, such as SAR-00001. The start of its SKUs                                                                |                                                     |
| `category_id`         | uuid        | links to `categories`                                         | Category. The old text field stays and is filled from it, so the API does not break                                             | Zoho `category_id`; GS1 product category            |
| `slug`                | text        | unique                                                        | Web address                                                                                                                     | Shopify `handle`                                    |
| `display_name`        | text        |                                                               | Name on the website, if different                                                                                               | GS1 product description                             |
| `short_description`   | text        |                                                               | One or two lines for lists                                                                                                      |                                                     |
| `details`             | jsonb       |                                                               | Answers to the configured fields: fabric, occasion, fiber content                                                               | Google `material`, `pattern`, `gender`, `age_group` |
| `care_instructions`   | text        |                                                               | How to wash or keep it                                                                                                          | FTC care labeling                                   |
| `tags`                | text[]      |                                                               | Free words for your own use                                                                                                     | Shopify `tags`                                      |
| `search_keywords`     | text[]      |                                                               | Extra words customers may type                                                                                                  |                                                     |
| `unit`                | text        | starts as `piece`                                             | Sold by: piece, pair, set                                                                                                       | Zoho `unit`; UN/ECE Rec. 20                         |
| `length_mm`           | int         | starts as `0`                                                 | Packed length                                                                                                                   |                                                     |
| `width_mm`            | int         | starts as `0`                                                 | Packed width                                                                                                                    |                                                     |
| `height_mm`           | int         | starts as `0`                                                 | Packed height                                                                                                                   |                                                     |
| `video_url`           | text        |                                                               | Product video link                                                                                                              |                                                     |
| `web_status`          | text        | one of `draft`, `published`, `unpublished`, starts as `draft` | Website state. Archived stays in the existing `status`                                                                          | Shopify product `status` and publication            |
| `site_mode`           | text        | one of `sell`, `coming_soon`, starts as `sell`                | Sell it, or show it as Coming Soon because you chose that                                                                       |                                                     |
| `publish_at`          | timestamptz |                                                               | Hidden from customers until then. Part of the published version                                                                 | Shopify `publishDate`                               |
| `published_at`        | timestamptz |                                                               | First published. Drives New Arrivals                                                                                            |                                                     |
| `approved_by`         | uuid        |                                                               | Who approved it                                                                                                                 |                                                     |
| `approved_at`         | timestamptz |                                                               | When                                                                                                                            |                                                     |
| `featured`            | boolean     | starts as `false`                                             | Shown first                                                                                                                     |                                                     |
| `badge`               | text        |                                                               | Short label, such as "Festive"                                                                                                  |                                                     |
| `web_sort`            | int         | starts as `0`                                                 | Order on the website. Part of the published version                                                                             |                                                     |
| `meta_title`          | text        |                                                               | Title for search engines                                                                                                        | Shopify `seo.title`                                 |
| `meta_description`    | text        |                                                               | Text for search engines                                                                                                         | Shopify `seo.description`                           |
| `sold_out`            | text        | one of `default`, `show`, `hide`, starts as `default`         | Keep it in the lists as Sold out, hide it there, or follow Settings. Its own page always answers. Part of the published version |                                                     |
| `default_supplier_id` | uuid        | links to `suppliers`                                          | Preferred supplier for reordering                                                                                               | Zoho `vendor_id`                                    |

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

| Column                  | Type   | Rule                                                       | Meaning                                                                              | Standard or source                 |
| ----------------------- | ------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------- |
| `kind`                  | text   | one of `order`, `direct`, `replacement`, starts as `order` | A normal order, a quick purchase in a shop, or free goods that settle a dispute      |                                    |
| `tax_cost_minor`        | bigint | starts as `0`, must be 0 or more                           | Tax on the bill that you cannot claim back. It becomes part of the cost of the goods |                                    |
| `tax_recoverable_minor` | bigint | starts as `0`, must be 0 or more                           | Tax you can claim back, such as some GST. Kept out of the cost                       |                                    |
| `details`               | jsonb  |                                                            | Answers to the configured fields                                                     |                                    |
| `incoterm`              | text   |                                                            | Who pays freight and insurance. It warns when freight could be counted twice         | Incoterms 2020: EXW, FOB, CIF, DDP |

#### `orders`

Customer orders from every channel.

| Column                | Type        | Rule | Meaning                                      | Standard or source     |
| --------------------- | ----------- | ---- | -------------------------------------------- | ---------------------- |
| `billing_address`     | jsonb       |      | Billing address, when the provider gives one |                        |
| `shipping_method`     | text        |      | Shipping option the customer chose           | Zoho `delivery_method` |
| `cancel_requested_at` | timestamptz |      | The customer asked to cancel                 |                        |
| `cancel_reason`       | text        |      | Why                                          |                        |

#### `suppliers`

Suppliers.

| Column    | Type  | Rule | Meaning                          | Standard or source |
| --------- | ----- | ---- | -------------------------------- | ------------------ |
| `details` | jsonb |      | Answers to the configured fields |                    |

#### `shipments`

Shipments from suppliers.

| Column       | Type  | Rule | Meaning                                                   | Standard or source |
| ------------ | ----- | ---- | --------------------------------------------------------- | ------------------ |
| `details`    | jsonb |      | Answers to the configured fields                          |                    |
| `carried_by` | text  |      | Person who carries the goods. Empty for a normal shipment |                    |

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
