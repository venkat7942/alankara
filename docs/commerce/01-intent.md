# Intent

## What I understood

You buy sarees, kurtis, jewellery, bags and home décor in India, bring them to the United States and sell them. Today Alankara covers the buying side and the warehouse. You want the whole business in one place, and you want it to be easy enough to run alone.

Your own sentence is the test for all of this:

> A product I create in my Admin Portal should appear on my website. A customer should be able to purchase it through the shopping cart. The resulting order should automatically appear in my Admin Portal. I should be guided through fulfillment using contextual next-step buttons until delivery is completed.

```mermaid
flowchart TB
  A[Buy from a supplier<br/>or in a shop] --> B[Ship to the US]
  B --> C[Count and check]
  C --> D[Know the full cost<br/>and set a price]
  D --> E[Publish]
  E --> F[Customer finds it]
  F --> G[Cart and payment]
  G --> H[Order appears<br/>in Admin]
  H --> I[Pick, pack, ship]
  I --> J[Delivered]
  J --> K[Books]
```

**Steps E, F and G do not exist today.** There is no customer website, cart or checkout anywhere in the code. The others exist, but the app does not tell you what to do next.

## Who uses it

| Person                     | What they do                                                                    | Now or later                                |
| -------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------- |
| You, the administrator     | Everything, with one login                                                      | Now                                         |
| A customer                 | Browses and buys without an account, then follows the order from a private link | Now                                         |
| A supplier                 | Uses the portal that already exists                                             | Kept as it is, no new work                  |
| Staff with separate roles  | The seven roles that exist keep working                                         | Managed later by the Druthion One Admin Hub |
| A customer with an account | Order history, saved addresses                                                  | Later                                       |

## What success looks like

1. You create "Emerald Green Silk Saree" at $79.99 with 10 units, and it is on the website within a minute of pressing Publish.
2. A guest buys 2 and pays $159.98 plus shipping.
3. The order is in Admin without you typing anything. 8 are free to sell.
4. Each screen shows one main button for the next step, until the order is delivered. The shelf then holds 8.
5. Two people cannot buy the same last piece.
6. You can fill a demo shop with one click, play through a week of business, and remove it again.

## What I will not do

- No workflow designer, rule engine or task engine. The next step is worked out from the record itself.
- No roles, users or access screens. That belongs to the Admin Hub. I only document the connection.
- No new services. Same two apps, same database.
- No theme change. Same colors, fonts and temple border. I used your template only as a checklist for behavior.
- No bank payments and no card numbers. The app records payments made elsewhere.
- No made-up reviews, policies, delivery promises or success messages.
- No change to UnderCover, Druthion One or the Druthion website.

## Where your prompts disagree, and what I chose

The later instruction wins.

| Subject           | One place says                              | Another says                   | I follow                                                                                      |
| ----------------- | ------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------- |
| Tasks             | Create a task for every unresolved issue    | No task engine                 | No tasks. The dashboard counts real records, and an item disappears when the record is fixed  |
| Roles             | Test ten roles                              | One administrator now          | One administrator. The existing role checks stay and stay tested                              |
| Workflow settings | Settings for workflow states                | No workflow configuration      | No editable states                                                                            |
| Customer login    | Registered customer checkout, account pages | Do not require registration    | Guest only. Accounts later                                                                    |
| Saree stock       | SAR-001 has 12 units                        | Test A starts with 10          | The test makes its own product, so both are true                                              |
| Checkout          | Five steps on your site                     | Do not build a second checkout | Shopify's page does those steps for real sales. The practice checkout shows them on your site |

**"Keep the settings for fields, choices, statuses and form layouts."** Those settings do not exist in Alankara today, so there is nothing to keep. I will build the useful part: categories decide which details a product form asks for, and you can edit the choices. I will not build a form or status designer.

I checked your sums. 100 units for ₹52,500 averages ₹525. 98 received is 95 good and 3 damaged, with 2 missing. After ₹75,000 paid and a ₹10,000 credit, ₹15,000 remains. The sample cart is $132.96. The category list has 33 subcategories. All are correct.

## Asked for earlier, not in this plan

Stock-count sessions, the Kanban board, the live map and Outlook email stay on the list for afterwards.
