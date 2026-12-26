# Test results

Run on December 25, 2026 on one computer: Postgres 17 with the real database files, both apps as they would be deployed, and a real browser (Chromium). Shopify, Books, Shippo, email, sign-in and file storage were played by a local test server. The AI model was played by a script. **No real provider took part in any result on this page.**

| Suite                                             | Checks | Passed | Failed |
| ------------------------------------------------- | ------ | ------ | ------ |
| API and rules (`npm test`)                        | 286    | 286    | 0      |
| Browser, whole journeys (`npm run test:e2e`)      | 183    | 183    | 0      |
| Business simulation, in the app and in `npm test` | 15     | 15     | 0      |

Also clean: formatting, lint, types, and `npm audit` with no known weak point in a package.

## The required interaction tests A to T

Real browser tests with a mouse or a keyboard. The words in quotation marks are what the suite prints.

| Test | What                                                        | Result | Proven by                                                                                                                                               |
| ---- | ----------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | Create a product with all eight steps                       | Passed | "a finished product is published"                                                                                                                       |
| B    | From step 8 back to step 2, edit the description            | Passed | "an earlier step can be changed and returns to the review"                                                                                              |
| C    | From step 8 to step 5, edit the price                       | Passed | "Fix now puts the cursor in the field", then the price is typed and saved                                                                               |
| D    | Save and return directly to step 8                          | Passed | "an earlier step can be changed and returns to the review"                                                                                              |
| E    | Refresh while editing and reopen the draft                  | Passed | "a refresh keeps the draft and the step"                                                                                                                |
| F    | Change a category and check dependent fields                | Passed | "F: changing the category asks first, and keeping it changes nothing", "F: the new category asks for its own details, and the old one is named as kept" |
| G    | Add a custom field, see it on the right product form        | Passed | "a new field appears in the product form"                                                                                                               |
| H    | Add a dropdown choice, use it at once                       | Passed | "a choice can be added and moved"                                                                                                                       |
| I    | Edit a homepage banner and publish it                       | Passed | "a saved banner stays private", "a published banner is on the website"                                                                                  |
| J    | Click every dashboard recommendation                        | Passed | "each of the 6 recommendations opens a list with that many records", "each of the 28 figures opens its own list", "the 9 quick actions open"            |
| K    | Open and create records through related lists               | Passed | "K: a new order from a supplier's list starts with that supplier", "K: a record in a related list opens"                                                |
| L    | Previous and next record                                    | Passed | "L: Next and Previous follow the list, and the first record has no Previous"                                                                            |
| M    | Return to a filtered list                                   | Passed | "Back returns to the same filtered list", in two places                                                                                                 |
| N    | Publish a product and buy it as a guest                     | Passed | "a guest pays and gets an order number"                                                                                                                 |
| O    | The order is in Admin and can be fulfilled                  | Passed | "the order is in Admin", "the customer sees it delivered"                                                                                               |
| P    | 10 units, 2 sold: 8 for sale, and one deduction at dispatch | Passed | "P: 10 units less 2 sold leave 8 for sale, with 10 still on the shelf", "P: dispatch takes 2 from the shelf once, even with a double click"             |
| Q    | Two customers, one last unit                                | Passed | "Q: two browsers, one last unit: one order, and the other is told that nothing was charged"                                                             |
| R    | No draft or unpublished product can be bought               | Passed | "R: a draft is not found, not accepted in a cart and not sold"                                                                                          |
| S    | Keyboard and phone layouts                                  | Passed | "S: each of the 62 pages fits a phone and a tablet", "S: a customer reaches the checkout with the keyboard alone, and sees where the focus is"          |
| T    | Every button does something                                 | Passed | "T: each of the 327 buttons does something", "T: each of the 273 links opens", "T: nothing broke while pressing them"                                   |

Test T presses every button and opens every link on every page of the practice shop. Buttons that delete, send or pay are pressed up to their question, and the question is then cancelled. Their effect is covered by the other tests.

## Tests A to E of your readiness prompt

| Test | What                                                   | Result | Proven by                                                                                                          |
| ---- | ------------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------ |
| A    | Emerald Green Silk Saree, from draft to the website    | Passed | "Emerald Silk Saree goes from draft to the website, with both events in the history"                               |
| B    | A guest buys 2 of 10 at $79.99, products $159.98       | Passed | "ten in stock, two sold, eight left, and the shelf goes down once". By hand: order SO-00049, $165.97 with shipping |
| C    | The order in Admin, picked, packed, shipped, delivered | Passed | "the order is in Admin", "the customer sees the tracking number", "shipping took nothing twice"                    |
| D    | Return after delivery                                  | Passed | "a guest returns part of a delivered order, you inspect it, and the money goes back once"                          |
| E    | What goes wrong: see below                             | Passed | Every line below                                                                                                   |

| Exception                    | What the customer or you see                                | Result |
| ---------------------------- | ----------------------------------------------------------- | ------ |
| 11 of 10 units               | "Only 10 of Cart saree left. You asked for 11."             | Passed |
| An unpublished product       | Taken out of the cart, with a message                       | Passed |
| A checkout that is left      | No order, no stock held                                     | Passed |
| A payment that fails         | No order. The same checkout can be paid again               | Passed |
| The payment message twice    | One order, one deduction                                    | Passed |
| The price changes in between | "The price of Cart saree is now $79.99." Nothing is charged | Passed |
| The last unit, two customers | One order. The other reads "Nothing was charged."           | Passed |
| Cancelled before dispatch    | Refunded, and the units are for sale again                  | Passed |

## The assistant: your 20 conversations

The scripted model says what a real model would ask the app to do. So these results prove that the app does the right thing with a request: finds the record, asks for what is missing, shows a card, changes nothing before you confirm. **How well a real model understands your sentences is Blocked** until your key is set.

| #   | You say                                     | What happened                                                          | Result |
| --- | ------------------------------------------- | ---------------------------------------------------------------------- | ------ |
| 1   | What should I do today?                     | The same steps as the dashboard, with links. Needs no model            | Passed |
| 2   | Add a new supplier                          | Asks for the name, shows a card, adds the supplier once                | Passed |
| 3   | I purchased 20 sarees for INR 1500 each     | Keeps product, amount and price, and says what is missing              | Passed |
| 4   | Change the quantity to 25                   | New card. The old one cannot be confirmed any more                     | Passed |
| 5   | Add a supplier invoice from an attachment   | Lines are read and added up by the app. A total that disagrees is said | Passed |
| 6   | Show my available inventory                 | Real stock in a table                                                  | Passed |
| 7   | Which products are missing images?          | The products, with links                                               | Passed |
| 8   | Calculate a 40% target margin               | The price from the pricing rules, with fees and shipping               | Passed |
| 9   | Prepare eligible products for publication   | Only ready ones on the card, the others with their reason              | Passed |
| 10  | Show today's paid customer orders           | The orders                                                             | Passed |
| 11  | Which orders need packing?                  | The orders                                                             | Passed |
| 12  | Open the first order                        | A link to that order                                                   | Passed |
| 13  | Add tracking information                    | A card with carrier and number for the order that was open             | Passed |
| 14  | Show products that need replenishment       | Products under their limit                                             | Passed |
| 15  | Show today's sales and gross profit         | The figures of the dashboard                                           | Passed |
| 16  | Find unpaid supplier bills                  | The bills                                                              | Passed |
| 17  | Show unfulfilled orders older than two days | The orders                                                             | Passed |
| 18  | Create a new product category               | A card, then the category                                              | Passed |
| 19  | Add a dropdown choice                       | Asks which list when it is not clear, then a card                      | Passed |
| 20  | Show all pending website readiness issues   | Products with what each is missing                                     | Passed |

| What can go wrong                      | What happens                                         | Result |
| -------------------------------------- | ---------------------------------------------------- | ------ |
| Wrong input                            | Said in words, nothing stored                        | Passed |
| Two records with that name             | Buttons to choose                                    | Passed |
| Supplier details missing               | Asks, and keeps a draft                              | Passed |
| The same invoice twice                 | The draft warns: "This may be the same bill"         | Passed |
| An answer that arrives in part         | Not used. You can ask again                          | Passed |
| The AI service is down                 | Says so. The suggestions still work                  | Passed |
| A person without the right             | Does not see the action and cannot run it            | Passed |
| Stopped in the middle, continued later | Conversation and draft are still there               | Passed |
| Confirm pressed twice                  | Done once                                            | Passed |
| The record changed since the card      | A new card with the new values                       | Passed |
| The database refuses                   | Shown as failed, nothing changed, can be tried again | Passed |
| Cancelled before confirming            | Cannot be confirmed any more                         | Passed |
| Telugu and mixed words                 | Reach the action unchanged                           | Passed |

**What the assistant cannot do.** It does not buy a shipping label, invite or remove a person, change a role or an API key, connect a service, delete a record, or edit the pages of the website except the announcement. It gives a link to the page instead. It writes down payments you made and prepares refunds, each on a card that you confirm. It cannot listen or speak.

## Every check by module

The numbers in [go-live readiness](go-live-readiness.md) count each check below once.

### Admin Portal

- the 20 conversations 1. What should I do today? answers from the records and needs no model (API, assistant)
- the 20 conversations 2. Add a new supplier: asks for the name, then shows a card, then adds it once (API, assistant)
- the 20 conversations 3. I purchased 20 sarees for INR 1500 each: keeps what is known and says what is missing (API, assistant)
- the 20 conversations 4. Change the quantity to 25: the card is corrected, the old one cannot be confirmed (API, assistant)
- the 20 conversations 5. Add a supplier invoice from an attachment: read, checked by our own arithmetic, and only then a card (API, assistant)
- the 20 conversations 6. Show my available inventory: answered from the records, without the model (API, assistant)
- the 20 conversations 7. Which products are missing images?: answered from the records, without the model (API, assistant)
- the 20 conversations 10. Show today's paid customer orders: answered from the records, without the model (API, assistant)
- the 20 conversations 11. Which orders need packing?: answered from the records, without the model (API, assistant)
- the 20 conversations 14. Show products that need replenishment: answered from the records, without the model (API, assistant)
- the 20 conversations 15. Show today's sales and gross profit: answered from the records, without the model (API, assistant)
- the 20 conversations 16. Find unpaid supplier bills: answered from the records, without the model (API, assistant)
- the 20 conversations 17. Show unfulfilled orders older than two days: answered from the records, without the model (API, assistant)
- the 20 conversations 20. Show all pending website readiness issues: answered from the records, without the model (API, assistant)
- the 20 conversations 8. Calculate a 40% target margin (API, assistant)
- the 20 conversations 9. Prepare eligible products for publication: only ready ones, and only after being sure (API, assistant)
- the 20 conversations 12 and 13. Open the first order, then add tracking to it (API, assistant)
- the 20 conversations 18. Create a new product category (API, assistant)
- the 20 conversations 19. Add a dropdown choice: asks where when it is not clear (API, assistant)
- every other action that changes something products, prices, photos and the website (API, assistant)
- every other action that changes something settings and suppliers (API, assistant)
- every other action that changes something from order to stock: order, shipment, tracking, goods in, bill and payment (API, assistant)
- every other action that changes something a delivered order and its return (API, assistant)
- every other action that changes something no action that changes something is left untried (API, assistant)
- when something is wrong wrong input goes back to the model in words, and nothing is stored (API, assistant)
- when something is wrong two records with that name become buttons (API, assistant)
- when something is wrong an answer that arrives incomplete is not taken for an answer, and the person can ask again (API, assistant)
- when something is wrong the service answers 401: says so without its own words, and costs no data (API, assistant)
- when something is wrong the service answers 429: says so without its own words, and costs no data (API, assistant)
- when something is wrong the service answers 529: says so without its own words, and costs no data (API, assistant)
- when something is wrong a role sees and gets only its own actions, and other people's conversations and cards are not there (API, assistant)
- when something is wrong stopped in the middle: keeps what was said, and goes on in the next question (API, assistant)
- when something is wrong a record that changed since the card was made is shown again and not touched (API, assistant)
- when something is wrong a step the database refuses is shown as failed, changes nothing, and can be tried again (API, assistant)
- when something is wrong a cancelled card cannot be confirmed, and the model is told (API, assistant)
- when something is wrong a draft from an earlier conversation can be finished later (API, assistant)
- when something is wrong Telugu and mixed words reach the actions unchanged (API, assistant)
- when something is wrong money: a refund is prepared, never more than was paid, and asked for once (API, assistant)
- settings, privacy and running without a service without a key the suggestions work, free text is not guessed, and a CSV can be read (API, assistant)
- settings, privacy and running without a service the key never appears in an answer, a card, a log row or what is stored (API, assistant)
- settings, privacy and running without a service the monthly limit stops the model but not the suggestions (API, assistant)
- settings, privacy and running without a service clearing a conversation removes its words, cards and files, and keeps the list of what was done (API, assistant)
- settings, privacy and running without a service every suggestion runs a real action with valid input or opens a real page (API, assistant)
- settings, privacy and running without a service every suggestion that answers from the records does so without an error (API, assistant)
- the helper on the website finds products and offers a cart button, from published content only (API, assistant)
- the helper on the website has no action that reaches orders, costs or the admin, whatever it is told (API, assistant)
- what stock, money and publishing depend on cannot be hidden (API, catalog)
- sample data is refused in a database with real records (API, demo)
- sample data shows what it would make (API, demo)
- sample data makes the whole set, once (API, demo)
- sample data covers every situation in the list (API, demo)
- sample data names my own order on a sample product, and removes nothing until I choose (API, demo)
- sample data leaves everything else as it was (API, demo)
- when a provider fails two workers never send the same item twice (API, operations)
- the business simulation scenario 1 (API, readiness)
- the business simulation scenario 2 (API, readiness)
- the business simulation scenario 3 (API, readiness)
- the business simulation scenario 4 (API, readiness)
- the business simulation scenario 5 (API, readiness)
- the business simulation scenario 6 (API, readiness)
- the business simulation scenario 7 (API, readiness)
- the business simulation scenario 8 (API, readiness)
- the business simulation scenario 9 (API, readiness)
- the business simulation scenario 10 (API, readiness)
- the business simulation scenario 11 (API, readiness)
- the business simulation scenario 12 (API, readiness)
- the business simulation scenario 13 (API, readiness)
- the business simulation scenario 14 (API, readiness)
- the business simulation scenario 15 (API, readiness)
- the business simulation sends nothing and can be removed as a whole (API, readiness)
- the readiness check covers every module and says what it cannot check (API, readiness)
- the readiness check names the record that fails, once, and forgets it when it is put right (API, readiness)
- the readiness check names each size of one product by itself (API, readiness)
- the readiness check is for administrators (API, readiness)
- a period counts days in the business time zone, not in UTC (API, reads)
- 28 every important action is in the audit history, which cannot be edited (API, scenario)
- 29 every read answers in its stated shape, with the whole story in the database (API, scenario)
- /dashboard needs few trips to the database (API, speed)
- /options needs few trips to the database (API, speed)
- dates today is the business date in the evening, not the UTC date (API, dates)
- dates a day starts at midnight in the business time zone, also when the clocks change (API, dates)
- dates adds days across months and leap years (API, dates)
- a customer order is guided from payment to delivery (API, guide)
- a customer order puts a cancellation first, and a second parcel before the first one arrives (API, guide)
- a customer order handles returns before it is closed, and still afterwards (API, guide)
- a customer order shows no button to someone who may not use it, and says who can (API, guide)
- a purchase order is guided until it is paid (API, guide)
- a purchase order asks for the payment that is due before the goods move (API, guide)
- a purchase order asks for a dispute only while units are not reported (API, guide)
- a shipment needs its import check before it can be delivered (API, guide)
- a shipment skips customs when a person carries it, and ends with its cost (API, guide)
- every page of the admin belongs to a module, and every link has a page (API, modules)
- old addresses open the right tab (API, modules)
- a person sees only the tabs of their roles (API, modules)
- an edit form shows the new value after saving (browser)
- settings saved (browser)
- invitation email was sent with the link (browser)
- the record shows its related lists with numbers (browser)
- a reload keeps what was typed (browser)
- Shopify messages point here (browser)
- the scheduler runs (browser)
- nothing is stuck (browser)
- each failure tile opens the page that shows it (browser)
- the dashboard recommends something (browser)
- the menu has 8 modules (browser)
- a page shows its module, tab and part (browser)
- an old Shopify address opens Messages (browser)
- the API reference opens (browser)
- each of the 6 recommendations opens a list with that many records (browser)
- a missing record shows a clear page (browser)
- without the API a form says so and keeps its text (browser)
- without the API a page says so and can be tried again (browser)
- each of the 28 figures opens its own list (browser)
- the 9 quick actions open (browser)
- the dates can be changed (browser)
- every record says what is next, and it leads somewhere (browser)
- a suggestion fills the box, puts the cursor there and sends nothing (browser)
- Shift and Enter starts a new line (browser)
- a suggestion is answered with real stock (browser)
- what is missing is said, and nothing is made up (browser)
- a value is corrected on the card itself (browser)
- the same conversation goes on beside other pages (browser)
- “open” opens the page and the conversation stays (browser)
- the panel and its conversation are still there after a reload (browser)
- Stop ends the answer and keeps what was said (browser)
- a service that is down is said plainly (browser)
- an earlier conversation opens again, with its cards as they are now (browser)
- an attached list is read into a draft that says what is missing (browser)
- minimized, the button is back and has the focus (browser)
- the settings test the connection and never show the key (browser)
- K: a record in a related list opens (browser)
- L: Next and Previous follow the list, and the first record has no Previous (browser)
- the preview lists the products and makes nothing (browser)
- the demo data is complete (browser)
- a sample record opens from the list (browser)
- going back removes nothing (browser)
- the set is removed and a new one can be made (browser)
- the two chosen situations are played and pass (browser)
- each result shows what was expected and what was found (browser)
- the results can be exported (browser)
- a second check is compared with the first (browser)
- Fix now opens the page where it is put right (browser)
- T: each of the 327 buttons does something (browser)
- T: each of the 273 links opens (browser)
- T: nothing broke while pressing them (browser)
- The deployed copy on Vercel answers (checked on the real system)

### Product Management

- a new draft says what is missing, and cannot be published (API, catalog)
- changes to a published product stay private until they are published, and can be discarded (API, catalog)
- a second tab cannot silently undo the first (API, catalog)
- a changed web address keeps working, and two products cannot share one (API, catalog)
- a price below the lowest needs a reason, and a sale must be lower (API, catalog)
- without a checkout a product can only be Coming Soon (API, catalog)
- a duplicate leaves out what belongs to the original (API, catalog)
- unpublishing takes the page and the public photos away, and keeps the originals (API, catalog)
- a later date in Show from hides a live product only after Publish Changes (API, catalog)
- a new field appears for its category, and a used choice survives being switched off (API, catalog)
- a category change keeps every answer (API, catalog)
- a category cannot stand under itself (API, catalog)
- filters the product list, and changes only the rules that are sent (API, catalog)
- 18 publishes to Shopify with stock, photo and collection (API, scenario)
- Shopify operations are valid in the published 2026-10 schema CHECK (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema PRODUCT_SET (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema PUBLICATIONS (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema PUBLISH (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema COLLECTION (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema COLLECTION_CREATE (API, shopify-schema)
- nothing can be bought when any part is missing (API, site-search)
- rule collections fill themselves (API, site-search)
- answers to fields the category does not have are kept and named (API, site-search)
- a choice that was switched off stays valid where it was stored, and nowhere else (API, site-search)
- a mandatory field counts only when it is shown (API, site-search)
- a choice can be added and moved (browser)
- a blocked step says why and offers the way out (browser)
- a wrong value is explained at its field, which gets the focus (browser)
- a value the server refuses is marked at its field too (browser)
- a new field appears in the product form (browser)
- a refresh keeps the draft and the step (browser)
- photo stored and listed (browser)
- every failed upload is named (browser)
- publishing waits for what is missing (browser)
- Fix now puts the cursor in the field (browser)
- an earlier step can be changed and returns to the review (browser)
- the browser's own Back button moves between steps (browser)
- a finished product is published (browser)
- a draft is lilac, not amber (browser)
- an empty step says what is missing (browser)
- Fix goes to the exact field (browser)
- Fix now lands on the exact field (browser)
- F: changing the category asks first, and keeping it changes nothing (browser)
- F: the new category asks for its own details, and the old one is named as kept (browser)
- F: going back finds the first details again (browser)

### Customer Website

- Emerald Silk Saree goes from draft to the website, with both events in the history (API, catalog)
- keeps website changes private until they are published, and can go back (API, catalog)
- shows an announcement only in its time, and a page only once it has text (API, catalog)
- a later change is named and not public yet (browser)
- a saved banner stays private (browser)
- the preview has three widths (browser)
- a published banner is on the website (browser)
- its picture loads (browser)
- a section can be moved (browser)
- an earlier version comes back into the draft (browser)
- a page shows its text (browser)
- every link of the home page opens (15) (browser)
- the website's helper shows real products (browser)
- S: every product card shows its picture at full width (browser)

### Search and Filter

- pages never repeat or skip a record, even when all were made at the same moment (API, reads)
- a wrong filter or a wrong ID is explained (API, reads)
- color, size, price and stock must be true of one variant (API, site-search)
- choices of one group widen, groups narrow, and a shade is found under its color (API, site-search)
- the number beside a choice is what choosing it gives (API, site-search)
- search takes part of a word, any case, SKU, category and color (API, site-search)
- sold out is always last, and sorting works (API, site-search)
- a page beyond the end shows the last page (API, site-search)
- a sale price counts only between its dates and only when lower (API, site-search)
- small helpers (API, site-search)
- Back returns to the same filtered list (browser)
- Back returns to the same filtered list (browser)
- a filter shows as many products as it says (browser)
- a second value of the same filter widens the list (browser)
- another filter narrows it (browser)
- sorting keeps the filters (browser)
- the address keeps filters and order (browser)
- one filter can be taken away (browser)
- Back brings it back (browser)
- Clear all shows everything again (browser)
- a price range shows only prices inside it (browser)
- the pages together show every product once (browser)
- search ignores case and can be narrowed with a filter (browser)
- searching for zzzqqq finds nothing and offers a way on (browser)
- searching for %_'"<b> finds nothing and offers a way on (browser)
- an empty search shows everything (browser)

### Inventory

- opening stock is counted once and can stay out of the books (API, catalog)
- safety stock is not for sale, and sold out follows the setting (API, catalog)
- ten in stock, two sold, eight left, and the shelf goes down once (API, checkout)
- stock 30 simultaneous reservations for 10 units: exactly 10 win (API, operations)
- stock an unpaid hold expires and gives its units back once (API, operations)
- stock adjustments and transfers with the same key happen once; write-offs reach the register (API, operations)
- stock the balance always equals the ledger (API, operations)
- Shopify orders 20 copies of a new order at once make one order and one reservation (API, operations)
- Shopify orders cancellation gives stock back once, on both sides (API, operations)
- Shopify orders a sale that happened while we were counting is not overwritten (API, operations)
- when a provider fails Shopify down: work waits, then goes through without repeating (API, operations)
- 12-14 receives 100, accepts 95; only 95 become sellable, once (API, scenario)
- 19-20 a customer buys two; free stock is 93 on both sides, exactly once (API, scenario)
- Shopify operations are valid in the published 2026-10 schema AVAILABLE (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema ACTIVATE (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema SET_AVAILABLE (API, shopify-schema)
- two fewer are for sale (browser)
- 95 of 100 are sellable (browser)
- shipping took nothing twice (browser)
- its units are for sale again (browser)
- published with 95 in stock and a photo (browser)
- P: 10 units less 2 sold leave 8 for sale, with 10 still on the shelf (browser)
- P: dispatch takes 2 from the shelf once, even with a double click (browser)

### Purchase and Supplier

- quick purchase makes the shop, the order, the bill, the payment and the shipment in one step, and only once (API, buying)
- quick purchase books the bill at the rate you typed, also when Settings has none (API, buying)
- quick purchase saves nothing when the bill does not add up (API, buying)
- purchase orders cannot skip approval, and keep their payment schedule at 100% (API, buying)
- disputes cover each bad unit once and credit it once (API, buying)
- disputes end with the bill's own credit when that comes first (API, buying)
- disputes end with a free replacement at the cost already paid (API, buying)
- disputes credit only their own units, and leave the rest of the bill's difference open (API, buying)
- disputes replace what no credit covers, and never what one does (API, buying)
- disputes all end with one credit for the whole difference (API, buying)
- disputes use a credit once when two bills are approved at the same moment (API, buying)
- disputes keep a replacement free when only part of it ships (API, buying)
- disputes open again when the replacement is cancelled (API, buying)
- disputes on a paid bill leave a credit for the next bill, or money that comes back (API, buying)
- your own suppliers and drafts can be invited later and keep buying (API, buying)
- the work that waits is counted exactly as its list shows it (API, buying)
- the work that waits includes a payment as soon as it is due, and drops it once it is written down (API, buying)
- the work that waits shows a role only what it can do (API, buying)
- purchasing matches with tolerances, catches price and double billing, and guards credits (API, operations)
- purchasing can require a second person to approve (API, operations)
- 1-2 invites a supplier, who registers (API, scenario)
- 2-3 supplier submits 10 products with sourcing details and prices (API, scenario)
- 4 approves five products (API, scenario)
- 5-7 orders 100 units, supplier accepts and reports progress (API, scenario)
- 8 supplier's invoice waits until the goods are counted (API, scenario)
- 9 records an advance once, even when sent twice (API, scenario)
- 15 the bill for 100 is held, then settled by an approved credit for 5 (API, scenario)
- 24 records the rest of what the supplier is owed (API, scenario)
- lines copied from a bill Pearl necklace 10 1200 (API, buying)
- lines copied from a bill Pearl necklace, 10, 1200.50 (API, buying)
- lines copied from a bill 2. Brass lamp x 4 x ₹1,250/- (API, buying)
- lines copied from a bill Kondapalli set of 5 dolls 3 Rs. 850 (API, buying)
- lines copied from a bill Brass bell 2024,5,250 (API, buying)
- lines copied from a bill "Bell, brass",5,"Rs. 1,250.50" (API, buying)
- lines copied from a bill name,quantity,price Brass bell,5,250 (API, buying)
- lines copied from a bill Silk saree 20 1,500 (API, buying)
- lines copied from a bill gives back what it cannot read instead of guessing (API, buying)
- payment schedule adds up to the total and knows what is due (API, buying)
- payment schedule fills the first parts with payments and lowers the last with a credit (API, buying)
- payment schedule reads as a sentence (API, buying)
- cancelling asks first, Escape keeps the order and the focus returns (browser)
- purchase order PDF (browser)
- the review cannot pay with gaps (browser)
- a refresh keeps the quick purchase (browser)
- a photo of the bill is kept with the draft (browser)
- pasted lines are read, and the one that is not understood stays (browser)
- a wrong total is explained at once (browser)
- it cannot be saved while the total disagrees (browser)
- the bill for 100 is on hold (browser)
- the bill is paid in full (browser)
- the supplier sees both payments (browser)
- a dispute can end with a free replacement order (browser)
- the bill matches, with its photo and its tax (browser)
- an unfinished supplier is picked up again and added (browser)
- the order starts with that supplier (browser)
- a schedule that is not 100% is shown (browser)
- a draft order can be changed (browser)
- the schedule knows what is due now (browser)
- a card pressed twice adds the supplier once and links to it (browser)
- the supplier is in the list once (browser)
- K: a new order from a supplier's list starts with that supplier (browser)

### Shipment

- purchase orders warn before freight is paid twice (API, buying)
- purchasing joins two orders in one shipment (API, operations)
- Shopify orders a label is bought once even with a double click (API, operations)
- 10-11 ships 100 units, documents required (API, scenario)
- a quick purchase becomes an order, a bill, a payment and a shipment (browser)
- carried goods still need the import check (browser)
- old label prices go away when the weight changes (browser)
- Logistics lists the delivered parcel (browser)
- Logistics opens at its first step (browser)

### Checkout

- the cart takes prices and stock from the server, and says what left the website (API, checkout)
- two people want the last piece: one gets it, the other is told before paying (API, checkout)
- nothing can be paid after its product left the website or the checkout closed (API, checkout)
- with Shopify connected the customer pays there, at our price, and the order finds its checkout (API, checkout)
- the cart is valid in the published 2026-10 Storefront schema (API, shopify-schema)
- the cart survives a reload (browser)
- a guest pays and gets an order number (browser)
- the cart is empty after the order (browser)
- R: a draft is not found, not accepted in a cart and not sold (browser)
- Q: two browsers, one last unit: one order, and the other is told that nothing was charged (browser)
- S: a customer reaches the checkout with the keyboard alone, and sees where the focus is (browser)
- without Shopify the checkout is blocked, not passed (browser)

### Payment

- a declined payment makes no order, and the same checkout can be paid after it (API, checkout)
- a practice message counts once, only with its signature, and only in a practice database (API, checkout)
- Shopify orders payment confirmed later, and an older copy arriving afterwards changes nothing (API, operations)
- Shopify orders payouts are recorded once (API, operations)
- Shopify orders registers each webhook once (API, operations)
- 27 replaying every webhook changes nothing (API, scenario)
- Shopify operations are valid in the published 2026-10 schema WEBHOOKS (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema WEBHOOK_CREATE (API, shopify-schema)
- a declined card leaves stock alone (browser)
- Shopify messages are accepted (browser)

### Order Fulfillment

- a guest asks to cancel, and you decide (API, checkout)
- an archived product keeps its orders and leaves the website (API, checkout)
- Shopify orders ships in two parcels (API, operations)
- Shopify orders an order for more than we hold is flagged, then filled when goods arrive (API, operations)
- Shopify orders an unknown SKU is held back until it is matched (API, operations)
- 21-22 picks, packs and ships; Shopify gets the tracking (API, scenario)
- Shopify operations are valid in the published 2026-10 schema ORDER (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema ORDERS_SINCE (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema FULFILLMENT_ORDERS (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema FULFILL (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema TRACKING (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema DELIVERED (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema CANCEL (API, shopify-schema)
- the order is in Admin (browser)
- the customer sees the tracking number (browser)
- the customer sees it delivered (browser)
- Admin shows the wish and the reason (browser)
- one order, 93 free on both sides (browser)
- Shopify has the tracking number (browser)
- another system lists orders with its key (browser)
- an order question leads to the page that checks the email first (browser)

### Returns

- an order refunded in full before it ships can still be cancelled, and nothing is refunded twice (API, checkout)
- a guest returns part of a delivered order, you inspect it, and the money goes back once (API, checkout)
- purchasing handles two shipments, partial receipts, damage and a returned lot (API, operations)
- Shopify orders return, inspection and refund: good units return to stock, the refund completes once (API, operations)
- Shopify orders a refund sent again after a lost answer is one refund (API, operations)
- Shopify orders our refund and Shopify's own message about it are recognised as one (API, operations)
- Shopify orders replacement ships as a free order (API, operations)
- when a provider fails a refused refund is shown as failed and can be tried again (API, operations)
- Shopify operations are valid in the published 2026-10 schema REFUND_PARENTS (API, shopify-schema)
- Shopify operations are valid in the published 2026-10 schema REFUND (API, shopify-schema)
- a cancelled order says so and is refunded (browser)
- refund confirmed by Shopify (browser)

### Finance

- when a provider fails Books: down, no confirmation, and a lost answer never count as delivered, and never post twice (API, operations)
- 16 landed cost is shared to the cent and finalized (API, scenario)
- 17 sets a selling price with its margin snapshot (API, scenario)
- 23 the customer invoice is a PDF (API, scenario)
- 25 every financial event reaches Books with its reference (API, scenario)
- 26 the dashboard agrees with the books (API, scenario)
- shares tax by value and knows what a trade term covers (API, buying)
- money converts exactly and rounds half away from zero (API, money)
- money shares always add up to the total (API, money)
- money refuses to share by nothing (API, money)
- money reads provider decimals without floating point (API, money)
- money keeps four decimals of unit cost (API, money)
- pricing matches the worked example: 6.50 landed, 19.99 price, 1.00 fees, 5.00 shipping (API, money)
- pricing a suggested price reaches the target margin (API, money)
- pricing says so when a margin is impossible (API, money)
- landed cost reconciles for every method (API, money)
- landed cost can carry the cost of lost units on the good ones (API, money)
- landed cost needs accepted units (API, money)
- Shopify operations are valid in the published 2026-10 schema PAYOUTS (API, shopify-schema)
- 30 percent advance is filled in (browser)
- landed cost is final (browser)
- a double click sets the price once (browser)
- customer invoice PDF (browser)
- orders CSV (browser)
- the recorded payment settles it (browser)
- Books confirmed every event (browser)

### Mobile

- nothing is wider than a phone (browser)
- the panel beside a page fits the screen (browser)
- the large panel fits the screen (browser)
- the panel on a phone fits the screen (browser)
- the first page on a phone fits the screen (browser)
- a phone filters in a panel over the page (browser)
- Demo data on a phone fits the screen (browser)
- Business readiness on a phone fits the screen (browser)
- S: each of the 62 pages fits a phone and a tablet (browser)

### Security

- supplier isolation, enforced by the database each supplier sees only its own rows (API, access)
- supplier isolation, enforced by the database a supplier cannot see a rival's quote on the same request (API, access)
- supplier isolation, enforced by the database prices, margins, customers, notes, costs and history are invisible to suppliers (API, access)
- supplier isolation, enforced by the database a draft order stays hidden until it is sent (API, access)
- supplier isolation, enforced by the database services refuse actions on another supplier's records (API, access)
- supplier isolation, enforced by the database suppliers cannot reach staff services (API, access)
- reads through the API a supplier never gets another supplier's record, whichever address it asks (API, access)
- reads through the API no supplier answer holds a staff field, at any depth (API, access)
- reads through the API suppliers are refused every staff read, staff every supplier read, and visitors both (API, access)
- staff roles a role sees only its part of the business (API, access)
- staff roles a deactivated person loses access at once (API, access)
- staff roles the last administrator cannot be removed (API, access)
- nobody writes to the database directly signed-in people and visitors have no write rights and visitors no read rights (API, access)
- nobody writes to the database directly an invitation works once and dies when replaced (API, access)
- every API route that is not public or for suppliers names who may use it (API, access)
- your own suppliers and drafts are private to the person who started them (API, buying)
- a visitor never receives a cost, a supplier, a margin or a note (API, catalog)
- the website's database role can read published views and nothing else (API, catalog)
- only the right people change these (API, catalog)
- a made-up visitor name does not lift the limit of the address it comes from (API, checkout)
- a guest opens an order only by its private link (API, checkout)
- a key is shown once and only its hash is stored (API, clients)
- a client can never be an administrator, now or later (API, clients)
- the hidden user gets no password link and is not in the list of people (API, clients)
- scopes and roles both decide (API, clients)
- money, people and settings refuse every key (API, clients)
- a replaced, expired, disabled or wrong key stops at the next request (API, clients)
- a key with an end date works through that day in the business time zone (API, clients)
- requests over the limit are refused, also when all are sent at once (API, clients)
- a change made with a key names the client in the audit history (API, clients)
- Shopify orders rejects forged messages and messages from other shops (API, operations)
- a role gets no money figure it may not see (API, reads)
- the screens hold no database client and nothing of the API app (API, boundaries)
- only a database on this computer counts as local (API, local)
- development refuses a remote database unless it was asked for by name (API, local)
- every route a key may use is in the file with its scope, body and answer, and no other route is (API, openapi)
- every read states what it returns (API, routes)
- a field that the shape does not list never leaves the server (API, routes)
- an answer that does not fit its shape is refused, not sent (API, routes)
- signed-out visitors land on sign-in (browser)
- the API refuses signed-out changes (browser)
- a supplier cannot open the admin area (browser)
- an answer to old numbers is dropped (browser)
- looking for an order gives nothing away (browser)
- a forged Shopify message is refused (browser)
- the scheduler needs its key (browser)
- a new API key is shown to the administrator (browser)
- the key is not shown again (browser)
- the key does nothing outside its scope (browser)
- a client that is turned off is refused (browser)
- the screens do not pass on jobs/daily (browser)
- the screens do not pass on webhooks/shopify (browser)
- a change from another site is refused (browser)
- the API takes no cookie (browser)
- page scripts cannot read the sign-in, and never call the API's address (browser)
- a sign-in that ran out is renewed in the middle of a form (browser)
- The five new migrations and their access rules on the hosted database (checked on the real system)
