# Gap analysis

"Before" is December 24, 2026. "Now" is what runs and was tested on a computer with a practice shop. What only a real provider can prove is in [go-live readiness](go-live-readiness.md).

| Feature                                | Before               | Now                                                                                        |
| -------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------ |
| Customer website                       | Missing              | Built: home, shop, categories, collections, search, product, wishlist, your own pages      |
| Cart and checkout                      | Missing              | Built, with a practice checkout. Shopify's page takes over when a store is connected       |
| Orders arriving by themselves          | Shopify orders only  | Also from the website, each once                                                           |
| Adding a product                       | One form             | Eight steps that keep a draft                                                              |
| Categories, details, choices           | One text field       | A tree with its own fields, changed in Settings                                            |
| Collections                            | Missing              | Built, by hand or by rule                                                                  |
| Public photos                          | Missing              | Resized copies are public, originals stay private                                          |
| Opening stock                          | No screen            | "Add stock you already have", traceable                                                    |
| Publishing, preview, versions          | To Shopify only      | Built. Changes stay private until published                                                |
| Next steps and dashboard               | Work list            | One suggestion on every record, recommendations and figures that open their list           |
| Quick purchase in a shop               | Missing              | Built, in one step from the shop's bill                                                    |
| Supplier without an invitation         | Missing              | Built                                                                                      |
| Payment schedule                       | One advance          | Any parts that make 100%                                                                   |
| Damaged and missing goods              | Counted only         | A dispute that ends in a credit, money back or a replacement                               |
| Returns asked by the customer          | Missing              | From the private tracking page                                                             |
| Low stock and buying more              | Built                | Kept, with the supplier filled in                                                          |
| Assistant                              | Missing              | Built. Every change needs your confirmation. Needs your key for free questions             |
| Sample data and simulation             | A developer's script | Screens in Settings and Reports                                                            |
| Readiness check                        | Missing              | 34 checks over 20 areas, with Fix now                                                      |
| Previous and next record, kept filters | Missing              | Built                                                                                      |
| Import and export of products          | Orders export only   | **Not built.** The specification had it as medium priority                                 |
| Changing many products at once         | Missing              | **Not built** as a screen. The assistant can publish and archive several after you confirm |

## Left out on purpose

- Workflow designer, task engine and a separate access administration: you removed them.
- Customer accounts: customers buy as guests. They find an order by a private link.
- Discount codes, sales tax and live shipping rates in the practice checkout: Shopify does these.
- Newsletter and reviews: nothing real would stand behind them yet.
- "Best selling" in the sort list: it appears when there are real sales.

## Waiting for later, as agreed

Stock-count sessions, a board view of orders, a map of shipments, Outlook.

## Future Druthion One Admin Hub

Another system can already read and write through the API with its own key, limits and history: [CONNECTING.md](../CONNECTING.md). Signing in through Druthion One is not built. It would replace the sign-in in one place, `apps/api/src/middleware`, and keep the roles.
