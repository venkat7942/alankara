# Alankara UI/UX design document

December 23, 2026

Every Alankara screen uses one set of tokens and one component library, whoever is looking at it: a customer, a supplier in India or the US warehouse team. This document is the source of truth. If a screen and this document disagree, the screen is wrong.

## Scope and what must be fixed

The rules cover three surfaces: the storefront, the admin at `/admin` and the supplier portal at `/supplier`. The admin and the portal already share components. The storefront has its own stylesheet, and the two have drifted apart.

| Element                 | Storefront today | Admin and supplier today | Rule from now on                          |
| ----------------------- | ---------------- | ------------------------ | ----------------------------------------- |
| Button and input height | 46 px            | 42 px                    | 44 px                                     |
| Button inside a table   | 38 px            | 34 px                    | 36 px                                     |
| Input corner radius     | 6 px             | 5 px                     | 6 px                                      |
| Body text               | 17 px            | 16 px                    | 16 px                                     |
| Muted text              | `#6a5d70`        | `#665a6c`                | `#665a6c`                                 |
| Quiet background        | `#f3f5ef`        | `#f4f6f1`                | `#f4f6f1`                                 |
| Waiting status class    | `pill go`        | `pill wait`              | `Status` component only                   |
| Temple border           | 12 px            | 8 px                     | 12 px storefront, 8 px admin and supplier |

Four problems affect accessibility or meaning, so they come first:

- **Input borders are too faint.** `#a096a5` on white is 2.84:1; the minimum for a control is 3:1. Use `#857a8b` (4.07:1).
- **The focus ring disappears on white.** Gold on white is 2.25:1. Use a brinjal ring on light areas and gold only on brinjal (6.59:1).
- **A failed item looks like a waiting one.** `failed` shows in amber. It must be red.
- **Risky actions use the browser’s own popup.** Replace `window.confirm` with the shared confirm dialog.

The values above come from the storefront and admin code written before the rename to Alankara. Check them against the current repository before starting. If the storefront runs on Shopify, its theme uses the same token values and class rules.

Dark mode and a native mobile app are out of scope.

## Design direction

Alankara looks like a Kanchi sari: a deep brinjal body, a zari gold edge, and plain white space everywhere else. The products carry the color.

1. **One flourish.** The temple border, a row of gold peaks, is the only ornament. It appears once per page, at the top edge of the content. No gradients, glows, paisley or mandala backgrounds.
2. **Same job, same component.** A purchase order, a customer order and a supplier bill use the same header, status, steps, table and history.
3. **Color means something.** Brinjal is for actions and navigation. Green, amber and red are for status only. Gold is never text on white.
4. **Lines before cards.** Separate content with space and thin lines. Use a tinted box only for an open form or a totals summary. No shadows, except on a dialog.
5. **Telugu and English are equals.** Both fonts cover both scripts, so a Telugu name never falls back to another typeface.

### What UI Pro Max contributed

UI Pro Max (`uipro-cli` 2.2.3) was run for this product. Its interaction rules are adopted here: visible labels, announced errors, 8 px between touch targets, loading states and scrollable tables.

Its automatic look was rejected: purple `#7C3AED`, green call-to-action buttons, and Fira Code headings. That is a generic dashboard style and would replace a brand you already have. If the tool suggests colors or fonts during the build, this document wins.

## Foundations

All values live in one file, `apps/web/src/app/tokens.css`. No other file may contain a hex color, a font name or a corner radius.

### Color

| Token         | Value     | Use                                             | Contrast           |
| ------------- | --------- | ----------------------------------------------- | ------------------ |
| `--ground`    | `#ffffff` | Page and input background                       |                    |
| `--wash`      | `#f4f6f1` | Hover, open form, totals box, photo placeholder |                    |
| `--ink`       | `#22142a` | Text                                            | 17.48:1 on white   |
| `--soft`      | `#665a6c` | Help text, table headings, dates                | 6.47:1 on white    |
| `--line`      | `#dcdfd5` | Dividers only, never a control border           |                    |
| `--edge`      | `#857a8b` | Input, select and stepper borders               | 4.07:1 on white    |
| `--brinjal`   | `#45133f` | Main button, side navigation, selected state    | 14.81:1 with white |
| `--brinjal-2` | `#5f2257` | Hover on brinjal                                | 11.33:1 with white |
| `--zari`      | `#e2a11c` | Temple border, focus ring on brinjal            | 6.59:1 on brinjal  |
| `--green`     | `#17693f` | Success text, finished steps                    | 6.71:1 on white    |
| `--kumkum`    | `#b5123a` | Errors, danger, sale price, cart count          | 6.75:1 on white    |

Ring charts have their own four colors, checked together for color blindness on white: `--ring-wait` `#c98708`, `--ring-move` `#7a4a86`, `--ring-done` `#4aa172`, `--ring-stop` `#a00f33`. `--edge` marks the part that is still quiet. They are never used for text.

### Type

Headings use Tiro Telugu, regular weight. Everything else uses Anek Telugu. Amounts, quantities and dates in columns use tabular figures, so digits line up.

| Role                     | Font        | Size and line height | Weight           |
| ------------------------ | ----------- | -------------------- | ---------------- |
| Storefront hero          | Tiro Telugu | 37 to 67 px, 1.1     | 400              |
| Page title (h1)          | Tiro Telugu | 30 px, 1.2           | 400              |
| Section title (h2)       | Tiro Telugu | 22 px, 1.2           | 400              |
| Small title (h3)         | Tiro Telugu | 18 px, 1.2           | 400              |
| Dashboard number         | Tiro Telugu | 25 px, 1.3           | 400              |
| Body, inputs, buttons    | Anek Telugu | 16 px, 1.5           | 400, buttons 600 |
| Help text, status, dates | Anek Telugu | 15 px, 1.5           | 400, status 600  |

Anek Telugu leaves room below the line for Telugu vowel signs, so Latin text sits high. Buttons, inputs, tabs and status labels add `--type-nudge` to their top padding to look centered.

### Space, shape and motion

| Token group    | Values                                                                      | Rule                                                                          |
| -------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Space          | 4, 8, 12, 16, 24, 32, 48, 64 px                                             | 16 px inside a group, 32 px between sections                                  |
| Radius         | 3, 6 px and full                                                            | 3 for photos, 6 for controls and boxes, full for status, tabs and chips       |
| Control height | 44 px, 36 px in tables                                                      | Same for buttons, inputs and selects                                          |
| Page width     | 1160 px storefront, 1280 px admin and supplier, 640 px reading and checkout |                                                                               |
| Breakpoints    | 560, 820, 1000, 1180 px                                                     | Mobile first, using `min-width` only                                          |
| Motion         | 150 ms, ease-out                                                            | Only when a person acts: open, close, confirm. Off when reduced motion is set |

### The token file

```css
:root {
  /* Colors from a Kanchi sari */
  --ground: #ffffff;
  --wash: #f4f6f1;
  --ink: #22142a;
  --soft: #665a6c;
  --line: #dcdfd5;
  --edge: #857a8b;
  --brinjal: #45133f;
  --brinjal-2: #5f2257;
  --zari: #e2a11c;
  --green: #17693f;
  --kumkum: #b5123a;

  /* Status: background and text */
  --st-idle-bg: #ece6ee;
  --st-idle: #22142a;
  --st-wait-bg: #fbe9c3;
  --st-wait: #22142a;
  --st-done-bg: #d3ebdc;
  --st-done: #0e4d2c;
  --st-stop-bg: #f8d9e0;
  --st-stop: #8b0c2b;

  /* Type */
  --display: "Tiro Telugu", Georgia, serif;
  --body: "Anek Telugu Variable", system-ui, sans-serif;
  --fs-hero: clamp(2.3rem, 8.5vw, 4.2rem);
  --fs-h1: 1.9rem;
  --fs-h2: 1.35rem;
  --fs-h3: 1.1rem;
  --fs-stat: 1.55rem;
  --fs-body: 1rem;
  --fs-small: 0.92rem;
  --type-nudge: 0.2em;

  /* Space */
  --s1: 4px;
  --s2: 8px;
  --s3: 12px;
  --s4: 16px;
  --s5: 24px;
  --s6: 32px;
  --s7: 48px;
  --s8: 64px;

  /* Shape, size, motion */
  --r-photo: 3px;
  --r-control: 6px;
  --r-full: 999px;
  --control: 44px;
  --control-small: 36px;
  --wide-store: 1160px;
  --wide-app: 1280px;
  --narrow: 640px;
  --move: 150ms ease-out;
}

:focus-visible {
  outline: 3px solid var(--brinjal);
  outline-offset: 2px;
}
.on-brinjal :focus-visible {
  outline-color: var(--zari);
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition: none !important;
    animation: none !important;
  }
}
```

## Shared components

Pages are assembled only from these components, which live in `apps/web/src/components`. A page never writes its own button, table, status label or form.

| Component                | Use it for                                                  | Rules                                                                                                                                                                                                                    |
| ------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Shell`                  | Frame of every admin and supplier page                      | Eight modules with an icon and a word: brinjal side navigation from 1000 px, a scrolling row on top below that. The tabs of the open module sit above the page. `modules.ts` decides both. Only links the person may use |
| `Head`                   | Top of every page                                           | Back link, title, status, then page actions on the right                                                                                                                                                                 |
| `Button` (new)           | Every action                                                | Variants `main`, `plain`, `danger`; sizes 44 and 36 px                                                                                                                                                                   |
| `ActionForm`             | Every form and every action that saves                      | Closed forms open in place. Shows its own result message                                                                                                                                                                 |
| `Field`                  | Every input                                                 | Visible label above, help text below, error under the input                                                                                                                                                              |
| `Status`                 | Every state of a record                                     | One mapping, below. Always words, never color alone                                                                                                                                                                      |
| `Steps`                  | Records that follow a path, such as an order or shipment    | A line through numbered dots: a tick for done, brinjal for now, with `aria-current`. On a phone, a path of six or more steps shows only its dots, and the status beside the title names the step                         |
| `Table`                  | Every list                                                  | Text left, numbers right, one link per row on the record number                                                                                                                                                          |
| `Tabs` and `Find`        | Filter and search above a list                              | Tabs first, then search. The filter stays in the web address                                                                                                                                                             |
| `Pages`                  | Long lists                                                  | Previous, page number, Next                                                                                                                                                                                              |
| `Facts`                  | Short details of one record                                 | Label above value. Empty values are hidden                                                                                                                                                                               |
| `Section`                | A titled group on a page                                    | One h2, 32 px above                                                                                                                                                                                                      |
| `Stats` (new)            | Dashboard numbers                                           | Number first, then plain words. Every tile links to its list                                                                                                                                                             |
| `Ring`                   | Parts of one whole on the dashboard                         | At most four parts. The list beside it says the same in words and numbers, and each line opens its records                                                                                                               |
| `Icon`                   | Next to a module or a main number                           | Line icons on a 24 unit grid, always with a word beside them                                                                                                                                                             |
| `Trail`                  | History of a record                                         | Newest first: what changed, who, when                                                                                                                                                                                    |
| `Documents` and `Upload` | Files and photos                                            | Shows the size limit before upload and each file’s progress                                                                                                                                                              |
| `ConfirmDialog` (new)    | Actions that cannot be undone, or that spend money          | Replaces `window.confirm`                                                                                                                                                                                                |
| `Notice` (new)           | Page-level message                                          | Good, waiting or problem. One at a time                                                                                                                                                                                  |
| `Empty` (new)            | A list with nothing in it                                   | Says what will appear here and offers the next action                                                                                                                                                                    |
| `ProductCard`            | Storefront product                                          | 4:5 photo, title, price. The whole card is one link                                                                                                                                                                      |
| `Totals`                 | Cart, checkout, order, invoice                              | Same line order everywhere: items, discount, shipping, tax, total                                                                                                                                                        |
| `Chat`                   | Customer messages, in the account and in admin              | Own messages on the right in brinjal                                                                                                                                                                                     |
| `Composer`, `Thread`     | Talking to the assistant, on the dashboard and in the panel | The box has a visible label. Enter sends, Shift and Enter starts a line. Ready questions only fill the box. Own words on the right on lilac, answers across the full width                                               |
| `PartView`               | What the assistant can show                                 | A fixed list: text, table, bars in one color, facts, links, choices, draft, card to confirm, notice. Nothing a model writes is ever run or shown as HTML                                                                 |
| Card to confirm          | One exact change the assistant prepared                     | Values, warnings, "Change values", then one button named after the action, "Put away" and the full form. Serious changes ask once more in `ConfirmDialog`                                                                |
| `Panel`                  | The assistant beside every page but the dashboard           | From 1180 px the page moves over, from 640 px it lies over the page, on a phone it fills the screen. The button stays clear of the buttons of a form                                                                     |
| `Helper`                 | The customer's helper on the website                        | Only shown when the assistant is set up. Products as small rows, "Add to cart" only on a press                                                                                                                           |
| `GuidePanel`             | What to do next, on every record                            | One sentence, one `main` button, at most two more as `plain`. It opens a page or a form, never acts by itself. Without the right role it says who can                                                                    |
| Dashboard                | First page after sign-in                                    | From top to bottom: the assistant's box, recommended next steps with their counts, figures for the chosen dates, quick actions. Every number opens the list it counted                                                   |
| Steps                    | Adding a product, a purchase in a shop                      | The steps are always visible with their state. A grey step says why. "Fix now" puts the cursor in the field                                                                                                              |
| Demo data, readiness     | Settings and Reports, administrators only                   | Progress that can be left and continued. Results in words: passed, failed, blocked, not tested. Blocked is never shown as passed                                                                                         |

### Buttons

- One `main` button per section. Everything else is `plain`.
- On a record, the next step of its path is the `main` button, also when it opens a form (`tone="main"`).
- The label says what happens: “Send to supplier”, not “Submit”.
- `danger` is outlined in kumkum, never solid, and sits last in the row.
- Leave at least 8 px between buttons.

| State          | What people see                                                       |
| -------------- | --------------------------------------------------------------------- |
| Hover          | `main` turns `--brinjal-2`; `plain` and `danger` turn `--wash`        |
| Keyboard focus | 3 px brinjal ring, or gold on brinjal                                 |
| Pressed        | Moves down 1 px                                                       |
| Working        | Label changes, such as “Saving”. The button locks and keeps its width |
| Disabled       | 55% opacity, with a line of text saying what is missing               |

### Status

Each status has one color everywhere. Add new ones to the map in `Status`, never on a page.

| Look  | Meaning                         | Statuses                                                                                                                                                                                   |
| ----- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lilac | Not started, or moving normally | Draft, Estimated, Invited, Registered, In procurement, Picking, Packing, Preparing, Shipped, Processing                                                                                    |
| Amber | Someone must act or answer      | Submitted, Under review, Negotiating, Sent, Open, Pending, Requested, Payment pending, On hold, Customs clearance, Partially received, Partially paid, Matched, Received                   |
| Green | Finished or agreed              | Approved, Active, Accepted, Selected, Awarded, Cleared, Inspected, Ready to ship, Delivered, Fulfilled, Paid, Refunded, Replaced, Released, Converted, Processed, Final, Completed, Closed |
| Red   | Stopped or failed               | Rejected, Declined, Cancelled, Suspended, Blocked, Void, Withdrawn, Dead, Failed                                                                                                           |

This changes today’s map in three ways. Failed turns red. Draft, Estimated, Picking, Packing, Preparing and Processing turn lilac, so amber always means “act”. Any status not listed shows in lilac until someone adds it.

### Forms

- Order fields the way the person has the information in hand. Mark optional fields “(optional)”; do not mark required ones.
- Use the right phone keyboard: `inputmode="decimal"` for money, `type="email"` for email.
- Name the currency in the label: “Amount in INR”.
- When saving fails, keep everything typed, show the reason beside the field and move focus to the first problem.
- Forms that record money use a repeat-safe key, so a double tap counts once.

### Tables

- Below 560 px, lists show each row as a stacked block: record number and status, then name and date, then amount.
- Detail tables with many number columns scroll sideways inside their own area, with the first column fixed.
- Dates read “Dec 23, 2026”. Money always shows its currency. INR amounts show the USD value under them in `--soft`.

### Loading

- Under 300 ms, show nothing.
- After that, show `--wash` blocks in the shape of the coming content.
- Reserve photo space with a fixed ratio, so the page does not jump.

## Page patterns

Six patterns cover every screen. Pick one before designing a new page, and keep its order of parts.

| Pattern   | Parts, top to bottom                                                                                                                                                                 | Screens                                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard | Greeting, the assistant's box, quick actions, recommended next steps, unfinished work, period, six main numbers with icons, two rings, best sellers and reorder, Needs action, money | Admin home, supplier home, reports                                                                                                                      |
| List      | Head with one main action, Tabs, Find, Table, Pages                                                                                                                                  | Suppliers, proposals, sourcing, purchase orders, bills, payments, shipments, products, inventory, orders, customers, returns, Books sync, audit history |
| Record    | Head with status, Steps, actions, Facts, sections in the wide column, documents and history in the narrow column                                                                     | One supplier, proposal, purchase order, bill, shipment, product, order                                                                                  |
| Form      | Head with back link, one open ActionForm, reference table below                                                                                                                      | New purchase order, new shipment, business profile, pricing, Shopify, settings                                                                          |
| Gate      | Centered column up to 560 px, brand, one form                                                                                                                                        | Sign in, set password, supplier registration                                                                                                            |
| Shop      | Header, content, footer, product photos first                                                                                                                                        | Home, category, product, cart, checkout, tracking, account, invoice, policies                                                                           |

### Admin and supplier portal

The supplier portal is the same shell with fewer links, not a second design. A purchase order looks the same to the buyer and the supplier. Only the actions differ.

The admin has eight modules. Each opens as tabs, and a tab may hold two parts. The same list lives in `apps/web/src/components/modules.ts`, which hides what a role cannot use. A module keeps the name of the job, so a person never has to know which screen came first.

| Module    | Tabs                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------ |
| Dashboard | (one page)                                                                                                               |
| Orders    | Orders, Returns, Customers                                                                                               |
| Suppliers | Suppliers, Ideas and quotes (Quotes, Supplier proposals), Purchase orders, Inbound, Bills and payments (Bills, Payments) |
| Inventory | Catalog, Stock, Pricing                                                                                                  |
| Logistics | Book, Dispatch, Track, Delivered                                                                                         |
| Shopify   | Products, Messages, Setup                                                                                                |
| Reports   | (one page)                                                                                                               |
| Settings  | Business, Warehouses, Connections, API clients (Clients, API reference), Books sync, History                             |

Three kinds of choice look different on purpose: **tabs** are underlined and change the page, **parts** are joined buttons and change the page inside a tab, and **filters** are pills and only narrow the list.

### Storefront

- **Header:** on a computer the name in the middle, search left, wishlist and cart right, and the menu centered below. On a phone: menu, name, cart. Sticky.
- **Announcement:** white on brinjal, above the header. It stands still. Moving text is hard to read and needs a stop button.
- **Home:** a brinjal hero with one tall photo in an arch, then a marigold strip of facts, categories in arches with their Telugu names, products, and one dark section with a photo and a short story.
- **Arch:** `--arch` rounds the top of a photo like the lamp niche beside a door. Only the hero, the categories and the story use it. Product photos stay square-cornered, so the goods are seen whole.
- **Marigold strip:** only facts that are true of every order. No promise about delivery days, returns or price.
- **House pictures:** two museum pieces, free of rights, stand in until you add your own. Their caption says that they are not for sale. They are in `apps/web/public/shop`, with their source in `components/shop/pictures.ts`.
- **Before the first publication:** the home page shows the newest products by itself. With no products it says that they are being added.
- **Grid:** two columns on a phone, four from 820 px.
- **Product:** photos left and details right from 820 px. Title, price, stock, quantity and “Add to cart” are visible without scrolling on a laptop.
- **Checkout:** 640 px column, totals always visible above the pay button, delivery time stated before payment.
- **After payment:** order number, expected shipping time and a tracking link.

## Accessibility and wording

The target is WCAG 2.2 level AA on every surface.

- Text contrast is at least 4.5:1, and control borders and focus rings at least 3:1.
- Every action works with a keyboard alone. A dialog holds focus while open and returns it when closed.
- Errors use `role="alert"`; success messages use `role="status"`.
- Nothing depends on color or hover alone.
- Pages work at 200% zoom and at 320 px wide, with no sideways scrolling outside tables.
- Product photos describe the item. Decorative images have empty alt text.
- Telugu text is marked `lang="te"` so screen readers pronounce it correctly.

### Wording

Use plain words and sentence case. An action keeps its name from the button to the result.

| Situation          | Write                                                                 | Not                        |
| ------------------ | --------------------------------------------------------------------- | -------------------------- |
| Button             | Record payment                                                        | Submit                     |
| Success            | Payment recorded.                                                     | Success!                   |
| Error              | Email or password is wrong.                                           | Oops, something went wrong |
| Connection problem | The server could not be reached. Check your connection and try again. | Error 500                  |
| Empty list         | No bills yet. Suppliers can send them from their portal.              | No data                    |
| Confirm title      | Cancel order PO-00012?                                                | Are you sure?              |
| Confirm buttons    | Cancel order, Keep order                                              | Yes, No                    |

Use one name for each thing on every screen: “purchase order” for what you buy, “order” for what a customer buys, “bill” for what a supplier charges you.

## Build plan

Build in this order. Each step ends with working screens and its own commit, and no step changes business logic, the API or the database.

1. **Setup.** Create a branch. Save this document as `docs/DESIGN.md` and point to it from `CLAUDE.md`. Install the UI tool.
   - Done when: existing tests pass before any change, and screenshots of every page are saved for comparison.
2. **Tokens.** Add `apps/web/src/app/tokens.css` and replace every literal color, font, radius and control height in `globals.css`.
   - Done when: a search for hex colors finds them only in `tokens.css`.
3. **Core components.** Add `Button`, `Notice`, `Empty`, `Stats` and `ConfirmDialog`. Update `ActionForm`, `Field`, `Status` and `Table`.
   - Done when: each component has a test for its states, and `window.confirm` is gone.
4. **Component page.** Add `/admin/design`, visible to administrators only, showing every component in every state.
   - Done when: it passes an automated accessibility check with no violations.
5. **Admin.** Group the navigation, then move pages to the patterns: lists, records, forms, home.
   - Done when: no admin page contains its own style or a raw button.
6. **Supplier portal.** Apply the same patterns with the supplier’s actions.
   - Done when: a purchase order matches the admin version side by side.
7. **Storefront.** Load the same tokens and match buttons, inputs, status and totals. On Shopify, copy the token values into the theme.
   - Done when: the drift table at the top of this document has no differences left.
8. **Final check.** Compare screenshots at 375, 768, 1024 and 1440 px.
   - Done when: every item in the checklist below is ticked.

### Start prompt for Claude Code

Install the tool in the repository folder first:

```bash
npm install -g uipro-cli
uipro init --ai claude
```

Then restart Claude Code and paste this:

```text
Read docs/DESIGN.md completely. It is the source of truth for all Alankara UI.

Use superpowers:using-superpowers, then superpowers:writing-plans to turn its
Build plan into docs/plans/design-system.md, with exact files and tests per task.
Then use superpowers:executing-plans to carry it out on a new branch.

Use frontend-design for layout and craft. Use ui-ux-pro-max only for UX and
accessibility checks. Ignore its color, font and style suggestions, and do not
run it with --persist: DESIGN.md already decides those.

Do not change business logic, API routes, database or access rules.
Compare the code with the "today" columns first and list anything that differs.
Take screenshots at 375, 768, 1024 and 1440 px after each surface.
Do not merge or deploy. Stop and show me the result.
```

### Consistency checklist

Check every pull request that touches a screen:

- [ ] The page uses one of the six patterns
- [ ] It uses only shared components, with no inline styles
- [ ] No hex color, font name or radius outside `tokens.css`
- [ ] One main button per section, labeled with what it does
- [ ] Every status goes through `Status`
- [ ] Empty, loading, error and success states exist
- [ ] It works by keyboard, and the focus ring is visible
- [ ] It works at 375 px, with 44 px touch targets
- [ ] Long names, Telugu text and large INR amounts do not break it
- [ ] A new or changed component also appears on `/admin/design`
