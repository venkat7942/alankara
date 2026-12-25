# Filter and search validation

Rule: two choices in one group mean either, two groups mean both, and color, size, price and stock must all be true of **one** variant.

"Unit" is `apps/api/tests/unit/site-search.test.ts`, "server" is the API tests with a real database, "browser" is `tests/e2e/filters.ts` with 30 sample products.

| #   | Checked                               | Result         | Proven by                                                                                        |
| --- | ------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------ |
| 1   | One filter                            | Passed         | Browser: a filter shows as many products as it says                                              |
| 2   | Several filters together              | Passed         | Browser: another filter narrows it. Unit: groups narrow                                          |
| 3   | Several values in one filter          | Passed         | Browser: a second value of the same filter widens the list                                       |
| 4   | Clear one filter                      | Passed         | Browser: one filter can be taken away                                                            |
| 5   | Clear all                             | Passed         | Browser: Clear all shows everything again                                                        |
| 6   | Search with filters                   | Passed         | Browser: search ignores case and can be narrowed with a filter                                   |
| 7   | Sorting with filters                  | Passed         | Browser: sorting keeps the filters. Unit: sold out is always last                                |
| 8   | Pages                                 | Passed         | Browser: the pages together show every product once                                              |
| 9   | Browser Back                          | Passed         | Browser: Back brings it back                                                                     |
| 10  | Filters in the address                | Passed         | Browser: the address keeps filters and order after a reload                                      |
| 11  | Phone                                 | Passed         | Browser: a phone filters in a panel over the page                                                |
| 12  | Nothing found                         | Passed         | Browser: searching for "zzzqqq" finds nothing and offers a way on                                |
| 13  | Counts                                | Passed         | Unit: the number beside a choice is what choosing it gives. Repeated by the readiness check      |
| 14  | Availability changes                  | Passed         | Server: ten in stock, two sold, eight left. Browser: its units are for sale again                |
| 15  | Red S and Blue L never show for Red L | Passed         | Unit: color, size, price and stock must be true of one variant                                   |
| 16  | Lowest and highest price              | Passed         | Browser: a price range shows only prices inside it                                               |
| 17  | Hidden and unpublished products       | Passed         | Browser: R. Server: a visitor never receives a cost, a draft answers "not found"                 |
| 18  | Filters of one category               | Passed         | Server: a new field appears for its category                                                     |
| 19  | Strange signs and an empty search     | Passed         | Browser: `%_'"<b>` finds nothing and breaks nothing, spaces show everything                      |
| 20  | Loading and failure                   | Passed in part | Browser: without the API a page says so and can be tried again. A slow network was not simulated |

## Filters that exist

Color, size, fabric, fit, pattern, sleeve, work type, occasion, jewellery type, finish, stone, material and the other choice fields of a category appear by themselves when products have them. Price, in stock and on sale are always there. Category, subcategory and collection are pages and buttons, not ticks.

**Inventory, Website, Filters** decides which are shown and in which order. A new choice field in **Settings, Fields and choices** can become a filter without programming.

## Sorting

Featured, newest, price up and down, name A to Z and Z to A, biggest discount. Best selling is left out until there are real sales.

## Known limits

- The search looks for words and parts of words. It does not forgive spelling mistakes.
- Speed was measured with 76 products, not with thousands.
