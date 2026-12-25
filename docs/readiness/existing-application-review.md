# Existing application review

What was there on December 24, 2026, before this work, read from the code and the database. The full list of tables is in [the existing tables](../commerce/05-existing-tables.md), the comparison with your prompts in [the specification](../commerce/02-spec.md).

## Kept as it was

| Part                                                                                         | State on December 24                                    |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Branding, colors, fonts, menu at the side                                                    | Kept. The menu keeps its eight entries                  |
| Two apps: the screens (`apps/web`) and the API (`apps/api`)                                  | Kept. The screens hold no secret and no business rule   |
| Supplier portal, invitations, proposals, quotes                                              | Worked. Kept                                            |
| Purchase orders, approval, shipments, counting, damaged units                                | Worked. Extended with a payment schedule and disputes   |
| Landed cost, bill matching, credits, supplier payments                                       | Worked. Kept                                            |
| Stock as an append-only list of movements                                                    | Worked. Kept. The website uses the same list            |
| Shopify orders, each imported once                                                           | Worked against a test server. Kept                      |
| Pick, pack, ship, returns, refunds                                                           | Worked. Extended with one clear next button             |
| Queue for messages to Shopify, Books, email and labels                                       | Worked. Kept                                            |
| Roles: administrator, procurement, warehouse, sales, fulfillment, finance, auditor, supplier | Worked, checked on the server and in the database. Kept |

## Missing on December 24

No customer website, cart or checkout. One free text field for the category. All photos private. No opening stock, no product steps, no publishing to a website, no dashboard recommendations, no assistant, no sample data, no readiness check.

## Changed without removing anything

- Old web addresses still open the right tab.
- API fields were added, none renamed or removed. The contract is in [API_CONTRACTS.md](../API_CONTRACTS.md).
- The database gets five new migration files. No old file was edited and no column is dropped.
