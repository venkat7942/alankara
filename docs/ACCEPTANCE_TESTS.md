# Acceptance tests

`tests/integration/scenario.test.ts` runs all 28 steps of the definition of done in order, on a real Postgres database built from the migrations. Step numbers are in the test names. Outside systems are played by `tests/support/providers.ts`.

| Also asked for                                   | Where                                                      |
| ------------------------------------------------ | ---------------------------------------------------------- |
| Permissions, supplier isolation                  | `tests/integration/access.test.ts`                         |
| Pricing, landed cost, exact sharing              | `tests/unit/money.test.ts`                                 |
| Simultaneous checkouts, expiry of holds          | `operations.test.ts`, stock                                |
| Partial receipt, partial shipment, damage        | `operations.test.ts`, purchasing                           |
| Matching, tolerances, double billing             | `operations.test.ts`, purchasing                           |
| Cancellation, refund, return, replacement        | `operations.test.ts`, Shopify orders                       |
| Repeated, late and forged webhooks               | `operations.test.ts`, Shopify orders, and steps 19, 20, 27 |
| Provider failure and recovery                    | `operations.test.ts`, when a provider fails                |
| Shopify request shapes                           | `tests/unit/shopify-schema.test.ts`                        |
| The same journey in a browser, phone and desktop | `tests/e2e/run.ts`                                         |
