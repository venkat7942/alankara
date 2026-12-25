# Specification

## What you have and what is missing

Read from the code and database, not guessed. "Must" means your main goal fails without it.

| Feature                                    | Today                                                            | What is missing                                             | Priority |
| ------------------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------- | -------- |
| Customer website                           | Missing                                                          | Every page                                                  | Must     |
| Cart and checkout                          | Missing                                                          | Everything                                                  | Must     |
| Orders arriving by themselves              | Exists for Shopify orders, each imported once                    | The link from the new website                               | Must     |
| Products and variants                      | Exists: name, SKU, price, photos, weight                         | Step-by-step form, options, website fields, copy, unpublish | Must     |
| Categories                                 | One free text field                                              | Tree, photos, own fields for each category                  | Must     |
| Collections                                | Missing                                                          | Everything                                                  | Must     |
| Public photos                              | Missing. All files are private                                   | Resized public copies                                       | Must     |
| Opening stock                              | The movement type exists, no screen uses it                      | "Add stock you already have"                                | Must     |
| Publishing                                 | To Shopify only, after the import check                          | Website status, preview, checklist, unpublish, schedule     | Must     |
| Pick, pack, ship, deliver                  | Exists                                                           | One clear next button                                       | Must     |
| Next steps and dashboard                   | Work list and rings exist                                        | Suggested step on every record, resume, quick actions       | Must     |
| Quick purchase in a shop                   | Missing. A bill needs a purchase order first                     | The six-step form                                           | High     |
| Add a supplier without inviting            | Missing. An email is required and the supplier starts as invited | "Add supplier"                                              | High     |
| Payment schedule 50/25/25                  | One advance only                                                 | A schedule for each order                                   | High     |
| Damaged and missing goods                  | Counted at receiving, credit notes exist                         | A dispute record that joins them                            | High     |
| Full cost, bill checking, supplier credits | Exists                                                           | Nothing                                                     |          |
| Returns and refunds                        | Exists                                                           | Customer asks from the tracking page                        | High     |
| Low stock and reorder                      | Exists                                                           | Preferred supplier and suggested amount on one screen       | Medium   |
| Import and export                          | Orders export only                                               | Products import and export                                  | Medium   |
| Bulk edit                                  | Missing                                                          | Status, category, collection, price                         | Medium   |
| Demo data                                  | A developer script                                               | Screen to create, view and remove a batch                   | High     |
| Readiness check                            | Missing                                                          | Everything                                                  | High     |
| Page navigation                            | Tabs and back links                                              | Previous and next record, remembered filters                | Medium   |

## Features

### 1. Categories, attributes and collections

- Your 6 categories and 33 subcategories, and your 9 collections, are filled in at the start. They are ordinary records: rename, move, hide or add your own.
- Each category lists the details it needs. A saree asks for fabric, border and blouse piece. A necklace asks for finish and stone. This list is also what you called a product template.
- A collection is filled by hand or by a rule. "Gifts Under $25" and "New Arrivals" fill themselves.
- A category with products cannot be deleted, only hidden.

### 2. Adding a product

Eight steps: Category, Details, Photos, Options, Cost and price, Stock, Website, Review.

- The product is a draft from the first step. Leave and come back at any time.
- Pick colors and sizes, and the app proposes the variants. You tick the ones you really have. SKUs are suggested and can be changed.
- Stock you already have is added as an opening count with a cost and a reason, so every unit can be traced. You say whether Druthion Books already knows this stock. If it does, no entry is sent, so its value is not counted twice. Stock from a purchase comes from receiving, never from typing.
- "Duplicate" copies everything except SKU, stock and history.

### 3. Prices

Purchase cost, full cost, regular price, sale price with dates, and lowest price. During a sale the regular price is the one crossed out. There is no separate "old price" to type, so a discount is always true. The screen shows what is left after fees and shipping, as it does today. A price below your lowest needs a written reason. The customer never sees any cost.

### 4. Publishing

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Approved: Approve
  Approved --> Draft: Changed before publishing
  Approved --> Published: Publish, or on its date
  Published --> Unpublished: Unpublish
  Unpublished --> Published: Publish again
  Published --> Archived: Archive
  Unpublished --> Archived: Archive
  Archived --> Draft: Restore
```

- With one administrator, Review shows "Approve and publish" as one button. Both steps are written in the history.
- Editing a published product changes its draft only. The page says "Unpublished changes" and has **Publish Changes**, Preview and Discard. Every published version is kept and can be restored. Stock is the exception: it is always live. Old orders keep their old price and name.
- **Four different words on the website and in Admin.** Published: customers can see it. Purchasable: they can also buy it. Coming Soon: you chose to show it without selling it. Sold Out: nothing is free to sell.
- A product is purchasable only when it is published, has a valid price, has stock free to sell and its checkout works. With Shopify that means the product is in step with Shopify. If any of these fails the buy button is gone, and Admin says why.
- Without a working checkout you can publish a product only as Coming Soon, and the review step says so.
- A planned publishing time and the dates of a sale work to the minute on your website.
- Shopify has its own status beside this one: Not connected, Pending, Successful, Failed, Retrying or Conflict. A failure there never hides behind a green tick here.

**Checklist before publishing**

| Check                                                         | If it fails                              |
| ------------------------------------------------------------- | ---------------------------------------- |
| Name, description, category that is active                    | Blocker                                  |
| At least one photo                                            | Blocker                                  |
| Each variant has its own SKU                                  | Blocker                                  |
| Valid price in dollars, not below the lowest without a reason | Blocker                                  |
| Required details of the category filled                       | Blocker                                  |
| Web address valid and not used by another product             | Blocker                                  |
| Import check cleared (a rule you already have)                | Blocker                                  |
| Weight                                                        | Blocker, because shipping prices need it |
| A working checkout, when you chose to sell it now             | Blocker. Choose Coming Soon, or connect  |
| Words describing each photo                                   | Warning                                  |
| Stock above zero                                              | Warning: shown as Sold out               |
| Search engine title and text                                  | Info: filled from the name               |

### 5. Website

| Page                                                   | Shows                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Home                                                   | Hero, categories, new arrivals and collections, all edited in Admin                                                       |
| Shop, category, collection, search                     | Products with filters, sort and count                                                                                     |
| Product                                                | Photos with zoom, options, quantity, stock, details, size chart when there is one, related products, Add to cart, Buy now |
| Cart                                                   | Photo, options, quantity, line and total, checkout                                                                        |
| Checkout and thank you                                 | See part 7                                                                                                                |
| Track order                                            | A private link that expires. Lost it? Enter number and email, and a new link is sent to that email address                |
| Wishlist                                               | Kept in the customer's own browser                                                                                        |
| Contact, About, FAQ, Shipping, Returns, Privacy, Terms | Your published text. Until you publish a policy it is not public, and its absence blocks go-live                          |

Newsletter sign-up and reviews are left out, because nothing real would stand behind them yet.

### 6. Filters and search

- Two choices in one group mean either: green or blue. Two groups mean both: green and silk.
- Color, size, price and stock must all be true of one variant you can buy. If a kurti comes in red S and blue L, "red and L" does not find it.
- Filters come from the attributes of the category, so new ones appear without programming.
- The number beside a choice is the number of products you would get by choosing it.
- Filters, sort, search and page are in the address, so Back, Refresh and sharing work.
- Search covers name, SKU, category, collection, color, material and your own keywords, with part of a word and any letter case.
- Nothing found: Clear filters, Browse all products, or a related category.
- Drafts and hidden products answer "not found", even with the exact address.

Sorting: featured, newest, price up and down, name A to Z and Z to A, biggest discount. Best selling appears once there are real sales.

### 7. Cart, checkout and order

1. The cart keeps only product and quantity. Prices always come from the server.
2. Going to checkout checks again that each product is published, in stock and at the same price. If anything changed, the customer sees what, and agrees before paying.
3. The customer pays. For real sales this is on Shopify's page. In demo mode it is the practice checkout, marked as practice.
4. The order is made only from the provider's signed message. Opening the thank-you page proves nothing by itself, so until the message arrives that page says "We are confirming your payment".
5. The order holds its units at once. Free stock goes down. The shelf goes down once, when the parcel ships.
6. The same message twice makes one order. A double click makes one checkout.
7. Failed or stopped payment: no order, the cart is kept, and the customer can try again.
8. Too few units: the customer is told how many there are.

A checkout that was started does not hold stock. The order does. If two people pay for the last piece in the practice checkout, the second is refused before "payment". On Shopify, Shopify's own stock check does that. If one still slips through, the order arrives with a stock problem flagged, as it does today, and you choose to refund or wait.

**After the order.** From the tracking page a guest can ask to cancel until the parcel ships, and ask to return some or all units after delivery. You decide on each one. The return form appears only after you set the number of days in Settings, because that is your policy. Both requests are sent to Shopify only when you approve them.

Selling at zero stock is not offered. Units you hold back as safety stock count as not for sale.

Discount codes, sales tax and shipping rates come from Shopify. The practice checkout has one sample shipping price and no tax, and says so.

### 8. What's next

Every record shows one main suggestion, other useful actions, and anything that blocks it with a link to fix it.

| Record         | State                             | Main button                                                   |
| -------------- | --------------------------------- | ------------------------------------------------------------- |
| Product        | Draft, something missing          | Fix the first missing item                                    |
|                | Draft, all done                   | Approve and publish                                           |
|                | Published                         | View on website                                               |
| Supplier       | Just added                        | Quick purchase, or create a purchase order                    |
| Quick purchase | Paid                              | Add shipment, or receive goods when you carried them yourself |
| Purchase order | Draft                             | Approve                                                       |
|                | Approved                          | Send to supplier                                              |
|                | Confirmed                         | Record advance, when one is due, otherwise add shipment       |
|                | Delivered                         | Receive goods                                                 |
|                | Received                          | Review the bill, then record the balance                      |
| Shipment       | On the way                        | Update tracking                                               |
|                | Delivered                         | Receive goods                                                 |
|                | Counted, units damaged or missing | Raise a dispute                                               |
|                | Counted                           | Calculate the full cost                                       |
| Order          | Payment pending                   | Review payment                                                |
|                | Paid                              | Start picking                                                 |
|                | Picking                           | Confirm picked                                                |
|                | Packing                           | Pack parcel                                                   |
|                | Packed                            | Add tracking and mark shipped                                 |
|                | Shipped                           | Update delivery                                               |
|                | Delivered                         | Nothing. Shown as complete                                    |
| Return         | Asked                             | Approve or refuse                                             |
|                | Received                          | Check the goods                                               |
|                | Checked                           | Refund, or send a replacement                                 |

Rules: it suggests and never acts by itself. It never approves, publishes, pays or ships without your click. A button you may not use is not shown. The server checks again when you press.

### 9. Dashboard

Quick actions, recommended next steps, continue where you left off, then today's numbers with a date choice. Each recommendation is a count of real records and opens exactly that list. "Continue" lists your unfinished drafts.

### 10. Buying

- **Quick purchase.** Shop, Bill, Products, Check, Payment, Done. You upload the bill and type or paste the lines. With an AI key the bill is read for you and you correct the result; without one you type or paste the lines. Underneath it uses the same tables as a purchase order, so cost, bills and stock work the same. You see it as DP-00006, not as an order you never placed. Tax on the bill, such as GST, is split into what you can claim back and what you cannot. Only the second becomes part of the cost of the goods. Ask your accountant which is which.
- **Goods you carry yourself.** The app makes a shipment marked "Carried by you", without tracking or airline papers. The import check stays, because goods in a suitcase are declared too.
- **Payment schedule.** Parts with a share and a moment: confirmed, dispatched, delivered, checked or a date. They must add up to 100%. A credit note lowers what is left.
- **Disputes.** Damaged or missing units suggest a dispute. It ends with a credit note, a replacement or a refusal. It is tied to the bill difference about the same units, so nothing is credited twice. If the bill is already paid, the credit waits for the next bill or is recorded as money returned. A replacement comes as a free order linked to the dispute, and its units take the cost you already paid.
- **Terms such as FOB or CIF.** When freight is already in the supplier's price, the app warns before you add it again.

### 11. Demo data and simulation

- Works only in a database marked as demo. In your real one the buttons are not there, and the server refuses.
- Makes your list: 8 suppliers, 2 warehouses, 60 products with 120 or more SKUs, 15 purchase orders, 5 quick purchases, 12 bills, 8 shipments, 6 receipts, 30 customers, 40 orders, 5 returns and 3 disputes. The amounts can be changed.
- It goes through the same rules as your own clicks, so totals agree.
- Photos are simple drawings marked as samples. Names start with "Sample", and emails use `example.com`, which cannot receive mail.
- Remove deletes that batch only. If you added a real record on top of a demo one, it lists them and stops.

### 12. Business readiness

A page in Reports. It runs the checks by area, keeps earlier results and compares them. Each failure says what is wrong, on which record, how serious it is, and has Fix now and Check again. Results can be exported.

A final report uses P0 to P3 and ends in GO LIVE, CONDITIONAL or NOT READY. It cannot say GO LIVE while real payment, email or Shopify is untested.

### 13. Configurations

Settings, Configurations. Choose Products, Suppliers, Purchases or Shipments, then:

| You can                                                                                                          | It changes                                       |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Add a field: label, help, kind, default, mandatory, show only when another field has some answer, order, section | The form, the record page and the review step    |
| Add, reorder and deactivate the choices of a drop-down                                                           | Every form that uses it. Old records keep theirs |
| Say which categories ask for a product field                                                                     | The product form of those categories             |
| Show a field as a list column, on the product page, or as a website filter                                       | Admin list, website                              |
| Order and hide form sections, list columns and related lists                                                     | Admin                                            |
| Change the words and color of a status                                                                           | Everywhere the status is shown                   |

You cannot switch off a check that protects money, stock or payments, or the built-in fields those checks need. The server refuses it. There is no workflow designer, task engine or access designer.

Settings has these areas: General, Product Catalog, Field Configuration, Forms and Lists, Status Configuration, Purchasing, Inventory, Pricing, Website, Shipping, Returns, Documents, Numbering, Integrations, AI Assistant, Demo Data and Audit History.

### 14. Steps, records and lists

**Steps.** One stepper is used for new products, quick purchases, suppliers, purchase orders, shipments, receiving, inspection, pricing and publishing.

- Every step name can be clicked. Its state is Not started, In progress, Completed, Needs attention, Blocked or Optional. A blocked step says why and offers the way out.
- Buttons: Previous, Next, Save Draft, Save and Exit, Preview, Cancel. When you came from Review, also **Save and Return to Review**.
- Moving between steps saves what you typed. It never publishes, posts, receives or pays. Refreshing the page brings everything back.
- Changing a category keeps answers that no longer apply, marks them, and asks before removing them.
- Review shows the current values with Edit beside each. **Fix now** opens the right step with the cursor in the right field.

**Records.** Back to list, Previous, Next, Edit, Save, Save Draft, Save and Close, Save and New, Cancel, Duplicate, Preview, Attachments, History and More actions. Back returns to the same search, filter, order, page and place in the list. Previous and Next follow that list. A copy never carries over SKU, barcode, stock, orders, numbers from other systems or its published state.

**Related lists.** Each shows its count. Its Add button opens a form with the parent already filled in.

### 15. Website Manager

Inventory, Website. Home banners and sections, announcement with dates, featured products and categories, collections, navigation, filters, About, Contact, FAQ, footer and policies. Each part has Edit, Add, Move up, Move down, Hide, Replace image, Preview for desktop, tablet and phone, Save Draft, Publish Changes and Restore an earlier version. Customers never see an unfinished edit.

### 16. Assistant

Its own document: [Assistant](07-ai-assistant.md).

## Rules for every screen

- Works from 320 px wide, with the keyboard, and with a screen reader.
- Shows loading, empty, no access, service not available and field errors.
- Warns before leaving unsaved changes.
- Going back returns to the same filter, page and place in the list.
- Says "practice" or "sample" wherever something is not real.

## Order of work

Each part can be used by itself when it is done.

| Part                       | You can then                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| 0. Separate database       | Try anything on your computer without touching your real records                                      |
| 1. Catalog                 | Set up fields, create a product step by step, review, preview and publish it                          |
| 2. Website                 | See it on your website, search and filter                                                             |
| 3. Buying it               | Buy it with the practice checkout, and get the order in Admin with its next steps through to delivery |
| 4. What's next everywhere  | Be guided on every record and from the dashboard                                                      |
| 5. Buying from India       | Quick purchase, add supplier, payment schedule, disputes                                              |
| 6. Assistant               | Ask and act from one box on every page. Customers get their own, limited helper                       |
| 7. Demo and readiness      | Fill a demo shop, run the scenarios, read the report                                                  |
| 8. Real Shopify test store | Pay with Shopify's test cards. Needs your store                                                       |

Your main goal is reached after part 3.

## How it will be proven

A test counts as passed only after it ran in a real browser against a running app and database. Pictures and record numbers go in the final report.

| Test                    | What must be true at the end                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Create a product     | $79.99, 10 units as opening stock, previewed, published, visible to a stranger                                                                    |
| B. Buy it as a guest    | 2 in the cart, $159.98 before shipping, payment confirmed, order number shown                                                                     |
| C. The order in Admin   | Same number, 2 units held, 8 free to sell, next step "Start picking"                                                                              |
| D. Fulfill it           | Shelf goes from 10 to 8 once, delivered, books entries written                                                                                    |
| E. Things that go wrong | 11 of 10 units, unpublished product, stopped checkout, failed payment and retry, the same message twice, price change, last piece, cancel, return |

Your 15 business scenarios run in part 7, with these totals checked:

| Scenario                        | Expected                                                 |
| ------------------------------- | -------------------------------------------------------- |
| 3. Three suppliers, one product | 100 units, ₹52,500, average ₹525, then freight on top    |
| 4. Partial delivery             | 95 good, 3 damaged, 2 missing                            |
| 6. Customer cart                | $132.96 before shipping and tax                          |
| 11. Last piece, two customers   | One order, stock never below zero                        |
| 13. Payment schedule            | ₹75,000 paid, ₹90,000 payable after credit, ₹15,000 left |
| 14. Filters                     | Each result compared with a direct count in the database |

All of these run on a phone, tablet and desktop size. Real Shopify payment and tax, and real email, stay "blocked" in the report until part 8. Your twenty screen tests, A to T, and your twenty assistant conversations are reported the same way: Passed, Failed, Blocked or Not tested.
