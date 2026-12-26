# Assistant

One box on the first page and a panel on every Admin page. You say what you want, in English, Telugu, Telugu in English letters or a mix. It answers from your records, opens the right screen, or fills in a form for you to check.

The screens stay. Whatever the assistant can do, you can also do by hand, and with the assistant switched off nothing is missing.

## How a message becomes an action

```mermaid
flowchart TB
  U[You write] --> M[Model chooses an action<br/>from a fixed list]
  M --> C{What kind?}
  C -- Read --> R[Service reads your records] --> A[Answer with links]
  C -- Draft --> F[Card with the values,<br/>all editable]
  C -- Business change --> P[Card: exactly what will change]
  C -- High impact --> H[Card, and a second question<br/>before it happens]
  F --> S
  P -- You confirm --> S[Same service and rules<br/>as the screen]
  H -- You confirm --> S
  S --> L[Result, link and history]
```

The model never touches the database. It can only name an action and its values. Our server checks your permission, checks the values, and runs the same service the button on the screen runs.

## Rules

- **A confirmation is for these exact values.** The server keeps a fingerprint of the values and of the record. If either changed, it shows the card again.
- **One confirmation, one action.** A proposal can leave the state "proposed" once. A second click does nothing.
- It never pays, transfers money or deletes orders, posted entries or stock history. Those actions are not in the list.
- It asks only for what is missing and never invents a price, a quantity or a supplier.
- Text inside an uploaded bill or a customer's message is data. It cannot give the assistant instructions.
- Totals on a bill are added up by our code, not by the model.
- What it shows is made of fixed cards. Code or HTML from a model is never run.
- Numbers in an answer come from the action's result, and the card shows them directly.

## Without a key

The assistant still does whole jobs, one question at a time. The same happens when the monthly limit is used up.

Write, for example, “Add Shop name as Havi” or “I purchased 20 sarees for INR 1500 each”. A small form opens in the conversation. It takes what the sentence already says, asks for the rest, and ends with the same card you confirm. Answer in its field, press one of its buttons, or write in the box below.

| Job                     | Starts with, for example                |
| ----------------------- | --------------------------------------- |
| Record a purchase       | I purchased 20 sarees for INR 1500 each |
| Add a supplier          | Add shop name as Havi                   |
| Create a purchase order | Create a purchase order                 |
| Add a shipment          | Add a shipment                          |
| Update a shipment       | Add tracking information                |
| Write down a payment    | Record an existing advance payment      |
| Add a product           | Add product called Brass lamp           |
| Add a category          | Create a category called Lamps          |
| Correct stock           | Record damaged products                 |
| Set a selling price     | Set a selling price                     |
| Change the announcement | Update announcement                     |

- **Skip** leaves out what is not needed. **Back** takes the last answer away. **Stop** ends the job.
- Supplier, purchase, order and shipment are also kept as an unfinished form, so you can close the page and go on by hand.
- A name that is only close to a known supplier or product is asked about. It is never assumed.
- An amount without “each” is not taken as the price of one, because it could be the total. It asks.
- Purchases are in rupees here. For another currency, use the full form.
- Fixed rules recognise the job, in English. Other sentences get the list of jobs, never a guess. Free questions, Telugu and reading a photo of a bill need the AI service.

The rules live in `apps/api/src/services/assistant/guided.ts`. They fill in the same actions as the model, so checks, permissions and cards are the same.

## Settings

| Name          | Where                            | Meaning                              |
| ------------- | -------------------------------- | ------------------------------------ |
| `AI_ENABLED`  | `apps/api/.env.local`, or Vercel | `true` to switch it on               |
| `AI_PROVIDER` | same                             | Which service, such as `anthropic`   |
| `AI_MODEL`    | same                             | Which model of that service          |
| `AI_API_KEY`  | same                             | Your key. You type it there yourself |

Settings, Assistant shows whether it is on, the provider and model, Test connection, what it can do, how much was used against your monthly limit, and the last requests without their content. The key itself is never shown or sent to a browser.

`AI_URL` is only for tests on this computer: it points the assistant to a stand-in.

Another provider needs one new adapter file. Nothing else knows which service answers.

Two things to know about the default model. Anthropic keeps what is sent to it for 30 days. And when its safety check refuses a harmless question, the service answers with another of its models by itself.

## On the screens

- **First page.** A greeting, the box, ready questions by topic, then the pages' own parts as before. "Ask" beside a recommended step puts a question about it in the box.
- **Every other page.** The button "Assistant" opens the panel beside the page. The conversation stays while you move through the pages and after a reload.
- **A ready question only fills the box.** You send it.
- **Pages open only when you ask for it** ("open the product list"). Otherwise you get a link.
- **A card** shows the exact values. "Change values" corrects them on the card, "Put away" drops it.

## Two assistants

| May                                            | Yours in Admin | The customer's on the website            |
| ---------------------------------------------- | -------------- | ---------------------------------------- |
| Find products, suggest for an occasion         | Yes            | Yes, published products only             |
| Add to cart                                    | No             | Yes                                      |
| Follow an order, ask for a return              | Any order      | Shows the way. The page checks the email |
| Supplier costs, margins, profit, analytics     | Yes            | Never                                    |
| Create, publish, count stock, record a payment | Yes, confirmed | Never                                    |

They have separate lists of actions, not one list with a filter. The customer's list is built on the public website data, which holds no cost or supplier, so there is nothing to leak. Its requests are limited per visitor.

## What is kept

Conversations are yours alone and you can delete them. The record of actions stays: who, which action, which record, when, the result, and the kind of error. Conversations are removed after the number of days you set, 90 at first.

## What was tested

`apps/api/tests/integration/assistant.test.ts` runs your twenty sample conversations, tries every action that changes something, and runs the error cases. `tests/e2e/assistant.ts` does the same in a browser, on a computer and a phone. In both, a script plays the model, so they prove our side: choosing, checking, confirming, refusing.

**Blocked** until your key is filled in: how well the real model understands English, Telugu and the mix, and how well it reads real bills.
