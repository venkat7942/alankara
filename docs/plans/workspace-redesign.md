# One-person workspace: what you asked for, structured

Draft for the owner's review, 25 December 2026. Nothing here is built yet.

**Goal:** you alone can run buying, stock, orders and logistics from a few clear screens.

**Sources:** your walkthrough, 7 pictures, the 40 Zoho Inventory API files (591 operations), and the ScienceSoft inventory demo.

## 1. What you asked for

| #   | Request                                                               | Today                                                         | Work                   |
| --- | --------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------- |
| 1   | Home page opens fast                                                  | Slow. Requests run one after another, with no loading picture | Fix                    |
| 2   | Fewer sidebar items: module, sub-module, tabs                         | 20 links in one list                                          | Change                 |
| 3   | Add a supplier directly, not only by invitation                       | Invitation only                                               | Build                  |
| 4   | Product ideas: what sells well, and where in India to buy it          | Suppliers send proposals; no market ideas                     | Build                  |
| 5   | Quote request: choose supplier, product, quantity; the email goes out | Works. The email waits until a mail service is connected      | Connect Outlook        |
| 6   | Purchase order you can print                                          | Works, as a PDF                                               | Restyle                |
| 7   | Jewellery choices ready to pick (necklace, headpiece and so on)       | Free-text category                                            | Build                  |
| 8   | Bills, matching, approval and payments in the supplier workspace      | Works, on separate pages                                      | Move                   |
| 9   | Orders as a Kanban board, in the sidebar                              | List with filters                                             | Build                  |
| 10  | Shopify connected, and what more it can do                            | Built, not connected                                          | Connect, then research |
| 11  | Inventory like Zoho: counts, low stock, transfers, landed cost, bills | Mostly there; see section 4                                   | Extend                 |
| 12  | Logistics: booking, dispatch, delivery, run sheet, tracking, totals   | Steps exist inside other pages                                | Build a module         |
| 13  | Steppers that show where each thing is                                | On some records                                               | Extend                 |
| 14  | Shipment map with Mapbox                                              | None                                                          | Build                  |
| 15  | Easy "add product" page                                               | Four separate places                                          | Build                  |
| 16  | Supplier rating                                                       | On-time and damage figures exist in Reports                   | Extend                 |
| 17  | Reports as a page of cards                                            | One long page                                                 | Restyle, add           |
| 18  | Good icons and a cleaner look                                         | No icons                                                      | Build                  |
| 19  | API clients (for example ServiceNow) and Swagger                      | Works; you said to keep it                                    | Keep, tidy the panel   |
| 20  | Demo data that shows the whole flow                                   | Small sample, for a local database only                       | Build                  |
| 21  | Automatic tests that walk through a complete business case            | 114 tests and a browser run                                   | Extend                 |
| 22  | One warehouse now, more later                                         | Supported                                                     | Keep                   |

**Left out, as you said:** fleet management, customer logins. The phone call in the recording was ignored.

## 2. Screens: 20 links become 8

| Module        | Tabs                                                                      | Replaces today                                                              |
| ------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Dashboard** | One page                                                                  | Home                                                                        |
| **Orders**    | Board, List, Returns, Customers                                           | Orders, Returns and refunds, Customers                                      |
| **Suppliers** | Suppliers, Ideas and quotes, Purchase orders, Inbound, Bills and payments | Suppliers, Proposals, Sourcing, Purchase orders, Shipments, Bills, Payments |
| **Inventory** | Catalog, Stock, Counts, Pricing                                           | Products, Inventory, Pricing                                                |
| **Logistics** | Book, Dispatch, Track, Delivered                                          | New; uses parcels and shipments                                             |
| **Shopify**   | Products, Messages, Setup                                                 | Shopify                                                                     |
| **Reports**   | Cards, each opens one report                                              | Reports                                                                     |
| **Settings**  | Business, Warehouses, Connections, API clients, Books sync, History       | Settings, API clients, Books sync, Audit history                            |

Old addresses keep working and open the right tab.

**Dashboard:** warehouse and period on top; number tiles (orders to ship, in transit, low stock, bills due, sales, profit); one ring for orders and one for stock; top sellers; what to reorder.

**Orders board:** New, Picking, Packing, Ready to ship, Shipped, Delivered, and a Problem column. A card moves by its next-step button; the API still decides which moves are allowed.

**Add product, one page:** photos, name, category, options, supplier, cost, price, opening stock. One Save, then "Publish to Shopify".

## 3. Workflow the screens follow

1. **Buy:** idea → quote request → quote → purchase order → supplier accepts → advance paid
2. **Bring:** inbound shipment → customs → received and checked → landed cost → bill matched → paid
3. **Sell:** price → published to Shopify → customer orders → board
4. **Send:** pick → pack → book → dispatch → track → delivered → return if needed

Each record shows its line as a stepper, with one main button for the next step.

## 4. Zoho Inventory compared with Alankara

Zoho's files describe requests and answers. They do not contain the logic behind them, so each missing function is written and tested in our own API. We take the functions and the flow, with our own code, wording, icons and brand.

| Group                     | Zoho files                                                                                                                                                                                                            | Decision                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Have it, in our form      | organizations, users, currency, contacts, items, batches, purchase orders, purchase receives, landed costs, bills, vendor credits, purchase returns, adjustments, packages, shipment orders, sales returns, locations | Keep. Add missing actions such as bulk approve, copy, comments |
| Build now                 | categories, item groups, contact persons, stock counting, replenishment, picklists for several orders, supplier add and edit                                                                                          | Phases 2 to 4                                                  |
| Shopify already owns      | sales orders, invoices, customer payments, credit notes, taxes, price lists                                                                                                                                           | Show them; do not keep a second copy                           |
| Build when needed         | transfer orders (second warehouse), composite items (gift sets), serial numbers (single valuable pieces)                                                                                                              | Later                                                          |
| Not useful for one person | move orders, put-aways, warehouse zones, retainer invoices, delivery challans, reporting tags, unit conversions, tasks                                                                                                | Skip unless you ask                                            |

## 5. Phases

Each phase ends with something you can open and check.

On 25 December 2026 phase 1 is built and tested on the branch `design-system`, and so is the speed part of phase 0 (Home from 1.9 s to 0.7 s with a database 40 ms away, measured locally). Going online waits for the owner.

| Phase | Result                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------- |
| 0     | Both apps online; Home opens fast                                                                 |
| 1     | New look: 8 modules, tabs, icons, steppers, dashboard. No function lost                           |
| 2     | Suppliers workspace: direct add, jewellery choices, ideas, quotes, purchase orders, bills, rating |
| 3     | Inventory: one-page add product, catalog, stock counts, reorder list                              |
| 4     | Orders board and the Logistics module with the map                                                |
| 5     | Connections: Shopify development store, Outlook, Mapbox                                           |
| 6     | Full demo story, report cards, and the automatic walk through it all                              |

The demo data starts small in phase 1 and grows with each phase, so no screen is empty while you review.

## 6. Decisions for the owner

1. **Demo data place.** Recommended: a second, separate Supabase project for the demo. Our rule is never to load samples into the real database, and stock history there cannot simply be deleted.
2. **Look.** Recommended: the layout of the demo (icon sidebar, tiles, tabs) in Alankara's brinjal and gold, not the demo's navy and green. `DESIGN.md` changes to match.
3. **Orders by phone or WhatsApp.** Recommended: Shopify only at first, so stock has one source.
4. **Supplier portal.** Recommended: keep it, unused. You do the supplier's steps yourself until you invite one.
5. **Product ideas.** No free official source gives "best sellers in the US" that we found. Recommended start: your own ideas list, each with ready search links to Indian marketplaces. A paid data source can come later.

## 7. What only the owner can provide

- Outlook: approve Alankara once on Microsoft's own sign-in page. Alankara never gets the password.
- Mapbox: a free account and a public token. Customer addresses are then sent to Mapbox to place the pin.
- Shopify: the development store and app (`GO_LIVE.md`, part E).
- Your real list of jewellery types, and the first supplier's items and prices.

## 8. Not verified

- The Home page slowness was read from the code, not measured on the owner's computer.
- The ScienceSoft demo is a set of pictures with fixed numbers, so only its layout could be studied.
- Outlook and Mapbox limits and prices must be checked before phase 5.
