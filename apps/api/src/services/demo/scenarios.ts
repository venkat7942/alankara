import { searchCatalogPages } from "./search";
import { ask } from "@/repositories/db";
import * as facts from "@/repositories/readiness";
import * as pv from "@/validators/purchasing";
import { proposal } from "@/validators/suppliers";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { addDays, today } from "@alankara/shared/utilities/dates";
import { formatMoney } from "@alankara/shared/utilities/money";
import { toUsdMinor } from "@/utilities/money";
import * as bills from "../bills";
import * as checkout from "../checkout";
import * as disputes from "../disputes";
import { linkOfCheckout } from "../guest";
import * as inventory from "../inventory";
import * as orders from "../orders";
import * as products from "../products";
import * as proposals from "../proposals";
import * as publishing from "../publishing";
import * as purchasing from "../purchase-orders";
import * as quick from "../quick-purchase";
import * as reads from "../reads";
import * as site from "../site";
import * as sourcing from "../sourcing";
import * as acts from "./acts";
import type { SampleProduct } from "./catalog";
import { draw } from "./drawings";

/**
 * The fifteen business situations of the specification, played through the same services as the buttons. What is proven
 * here is what the server does. The screens named in the steps are checked by the browser tests, which is said in the result.
 */
export type Stage = { warehouse: string; bin: string };
export type Checked = { what: string; expected: string; actual: string; ok: boolean };
export type Link = { name: string; path: string };
type Tools = {
  c: acts.Crew;
  actor: Actor;
  at: Stage;
  /** Four letters that keep the names of this run apart from another. */
  key: string;
  check: (what: string, actual: unknown, expected?: unknown) => void;
  link: (name: string, path: string) => void;
};
export type Scenario = {
  n: number;
  title: string;
  actor: string;
  before: string;
  steps: [screen: string, button: string, input: string][];
  workflow: string;
  tasks: string;
  stock: string;
  money: string;
  play: (t: Tools) => Promise<void>;
};
const rupees = (n: number) => `INR ${(n / 100).toLocaleString("en-US")}`;
/** The words of a refusal, or "allowed". */
const refusal = (act: () => Promise<unknown>) =>
  Promise.resolve()
    .then(act)
    .then(
      () => "allowed",
      (e: Error) => e.message,
    );
const sample = (code: string, name: string, more: Partial<SampleProduct> = {}): SampleProduct => ({
  code,
  name,
  category: "sarees",
  rupees: 1000,
  price: 4999,
  stock: 10,
  shape: "saree",
  colors: ["green"],
  sizes: [],
  made: "silk",
  details: { fabric: "silk" },
  collections: [],
  occasion: ["festival"],
  grams: 400,
  sale: 0,
  state: "live",
  ...more,
});
const make = (t: Tools, p: SampleProduct, supplier: string | null = null) =>
  acts.makeProduct(t.c, { ...p, code: `${p.code}-${t.key}` }, 1, {
    bin: t.at.bin,
    supplier,
    images: true,
    publish: true,
    maxVariants: 12,
  });
/** A supplier, and a product with nothing on the shelf yet. */
const vendor = async (t: Tools, name: string) =>
  (await acts.addSupplier(t.c, [`Sample ${name}`, name, "Hyderabad", "Telangana"], t.key)).id;
const bare = (t: Tools, code: string, name: string, more: Partial<SampleProduct> = {}) =>
  make(t, sample(code, name, { stock: 0, state: "ready", ...more }));
const stockOf = async (variantId: string, warehouse: string) => {
  const s = await acts.row("variant_stock", { variant_id: variantId, warehouse_id: warehouse });
  return { on_hand: s?.on_hand ?? 0, reserved: s?.reserved ?? 0, free: (s?.on_hand ?? 0) - (s?.reserved ?? 0) };
};
const moves = (variantId: string, type: string) =>
  acts.rows("inventory_movements", { variant_id: variantId, type }).then((r) => r.reduce((n, m) => n + m.quantity, 0));
const events = (type: string, ids: string[]) =>
  acts.rows("financial_events", { type, source_id: ids }).then((r) => r.reduce((n, e) => n + e.amount_minor, 0));
const poOf = (t: Tools, id: string) => reads.purchaseOrder(t.actor, id);
const orderOf = (t: Tools, id: string) => reads.order(t.actor, id);
const statusOf = async (
  table: "orders" | "purchase_orders" | "shipments" | "supplier_bills" | "customer_returns",
  id: string,
) => (await acts.row(table, { id }))?.status ?? "missing";
const shopper = (t: Tools, n: number, name: string) => acts.buyer(n, name, ["Phoenix", "AZ", "85001"], t.key);
const payment = (who: acts.Buyer) => ({
  email: who.email,
  address: {
    name: who.name,
    phone: "",
    line1: "1 Sample St",
    line2: "",
    city: who.city[0],
    state: who.city[1],
    postal_code: who.city[2],
    country: "US" as const,
  },
  result: "paid" as const,
});
type Bag = { id: string; quantity: number; price: number }[];
const cart = (lines: Bag) => lines.map((l) => ({ variant_id: l.id, quantity: l.quantity, price_minor: l.price }));
/** Through the cart, the checkout and the practice payment, as a customer who is not signed in. */
async function buy(who: acts.Buyer, lines: Bag) {
  const opened = await checkout.start({ key: crypto.randomUUID(), lines: cart(lines) }, "sample visitor"),
    paid = await checkout.practicePay(opened.id, payment(who), "sample visitor"),
    done = await acts.need(acts.row("checkouts", { id: opened.id }), "The checkout");
  return { checkout: done, paid, order: await acts.need(acts.row("orders", { id: done.order_id! }), "The order") };
}

export const SCENARIOS: Scenario[] = [
  {
    n: 1,
    title: "Direct shop purchase in India",
    actor: "Owner, in the shop",
    before: "A warehouse with a shelf, and an INR rate.",
    steps: [
      ["Suppliers", "Add a supplier", "Name and place. No invitation is sent."],
      [
        "Purchase orders, Quick purchase",
        "Save the purchase",
        "Shop invoice, 20 products of 2 units, INR 200 each, paid in cash.",
      ],
      ["Inbound shipment", "Upload, Mark dispatched, Mark delivered", "Freight paper, carrier and tracking number."],
      ["Inbound shipment", "Count the goods", "40 accepted."],
      ["Inbound shipment", "Add a cost, Finalize landed cost", "Freight of $80."],
      ["Product, Prices", "Save, then Approve and publish", "A price for 2 of the 20 products."],
    ],
    workflow: "Purchase to shipment to count to landed cost to price to website.",
    tasks: "The shipment asks for its next step until everything is counted.",
    stock: "40 units are added when they are counted, none before.",
    money: "INR 8,000 is written down as already paid. $80 of freight is shared over 40 units.",
    async play(t) {
      const s = await acts.addSupplier(t.c, ["Sample Laad Bazaar shop", "Salma", "Hyderabad", "Telangana"], t.key);
      t.link(s.name, `/admin/suppliers/${s.id}`);
      t.check(
        "The supplier was not invited",
        (await acts.rows("supplier_invitations", { supplier_id: s.id })).length,
        0,
      );
      const wall = await acts.need(acts.row("categories", { slug: "wall-hangings" }), "The category");
      const made = await quick.create(
        t.c.owner,
        pv.quickPurchase.parse({
          supplier_id: s.id,
          shop: null,
          warehouse_id: t.at.warehouse,
          invoice_number: `S01-${t.key}`,
          invoice_date: today(),
          lines: Array.from({ length: 20 }, (_, i) => ({
            variant_id: null,
            name: `Sample shop find ${i + 1} ${t.key}`,
            category_id: wall.id,
            quantity: 2,
            unit_cost_minor: 20_000,
          })),
          total_minor: 800_000,
          payment: { amount_minor: 800_000, method: "Cash", reference: "SAMPLE, no money moved", paid_on: today() },
          carried_by: "",
          notes: "Sample",
        }),
      );
      const lines = await acts.rows("po_lines", { purchase_order_id: made.id });
      t.check("Products added from the invoice", lines.length, 20);
      const [paid] = await acts.rows("supplier_payments", { purchase_order_id: made.id });
      t.check("Payment written down", rupees(paid?.amount_minor ?? 0), rupees(800_000));
      const po = await acts.need(acts.row("purchase_orders", { id: made.id }), "The order");
      const box = await acts.send(t.c, made.id, s.id);
      t.link(box.number, `/admin/shipments/${box.id}`);
      t.check(
        "Freight papers on the shipment",
        (await acts.rows("documents", { owner_type: "shipment", owner_id: box.id, uploaded: true })).length,
        2,
      );
      t.check("Stock before the count", await moves(lines[0]!.variant_id, "receipt"), 0);
      await acts.arrive(t.c, box.id);
      await acts.count(t.c, box.id, t.at.bin);
      t.check(
        "Units on the shelf",
        (await Promise.all(lines.map((l) => moves(l.variant_id, "receipt")))).reduce((a, b) => a + b, 0),
        40,
      );
      await acts.freight(t.c, box.id, 80);
      await acts.landed(t.c, box.id);
      const run = await acts.need(acts.row("landed_cost_runs", { shipment_id: box.id }), "The landed cost");
      const costs = await acts.rows("landed_cost_lines", { run_id: run.id });
      t.check(
        "Landed cost in dollars",
        formatMoney(
          costs.reduce((n, l) => n + l.total_minor, 0),
          "USD",
        ),
        formatMoney(toUsdMinor(800_000, po.fx_rate) + 8000, "USD"),
      );
      for (const l of lines.slice(0, 2)) {
        const v = await acts.need(acts.row("variants", { id: l.variant_id }), "The product");
        await products.save(t.c.owner, v.product_id, {
          description: "A sample find from a shop.",
          details: { material: "wood" } as never,
          compliance_status: "cleared",
        });
        await products.saveVariants(t.c.owner, v.product_id, {
          variants: [{ id: v.id, weight_g: 300, price_minor: 1499, price_reason: "Sample price" }],
        });
        await products.saveImages(t.c.owner, v.product_id, [
          {
            document_id: await acts.addPhoto(t.c, v.product_id, await draw("hanging", "#b5123a", 2), "find.jpg"),
            alt: "Drawing of a wall hanging",
            variant_id: null,
          },
        ]);
        await publishing.publish(t.c.owner, v.product_id, { mode: "sell", note: "Sample" });
        const p = await acts.need(acts.row("products", { id: v.product_id }), "The product");
        t.link(p.name, `/admin/products/${p.id}`);
        const page = await site.product(p.slug!);
        t.check(`On the website: ${p.name}`, "variants" in page ? page.variants[0]!.buy : "missing", "ok");
      }
    },
  },
  {
    n: 2,
    title: "Supplier proposal to purchase order",
    actor: "Supplier, then procurement, then finance",
    before: "Three suppliers who can sign in.",
    steps: [
      ["Supplier portal, Products", "Send for review", "15 proposals from three suppliers."],
      ["Supplier proposals", "Approve", "10 are chosen, 5 are refused."],
      ["Quotes", "Choose this quote", "Rates of INR 400, 380 and 420, lead times of 20, 30 and 10 days."],
      ["Purchase order", "Approve, Send", "10 products, 40% before the work, 60% after the goods are checked."],
      ["Supplier portal, Purchase order", "Accept", ""],
      ["Purchase order", "Record a payment, Enter the bill", "The advance, then the bill."],
      ["Inbound shipment", "Count the goods", "Everything in good order."],
      ["Bill", "Approve, Record a payment", "The balance."],
    ],
    workflow: "Proposal, choice, quote, order, advance, bill, shipment, count, balance.",
    tasks: "The order asks for the advance once it is accepted.",
    stock: "100 units after the count.",
    money: "INR 40,000 in advance and INR 60,000 as the balance. Nothing is left to pay.",
    async play(t) {
      const who = [await vendor(t, "Weaver"), await vendor(t, "Dyer"), await vendor(t, "Printer")];
      const sent = [];
      for (let i = 0; i < 15; i++) {
        const me = acts.contactOf(who[i % 3]!);
        const p = await proposals.save(
          me,
          null,
          proposal.parse({
            name: `Sample idea ${i + 1} ${t.key}`,
            category: "Accessories",
            description: "Sample",
            unit_cost_minor: 40_000,
            moq: 5,
            weight_g: 200,
            lead_time_days: 14,
          }),
        );
        await proposals.move(me, p.id, "submitted");
        sent.push(p.id);
      }
      t.check("Proposals sent", (await acts.rows("proposals", { id: sent, status: "submitted" })).length, 15);
      const chosen: string[] = [];
      for (const [i, id] of sent.entries()) {
        const r = await proposals.decide(t.c.owner, id, {
          approve: i < 10,
          note: i < 10 ? "" : "Sample: not this time",
          sku: `S02-${t.key}-${i + 1}`,
        });
        if ("product_id" in r && r.product_id) chosen.push(r.product_id);
      }
      t.check("Products chosen", chosen.length, 10);
      const variants = await acts.rows("variants", { product_id: chosen }, "sku");
      const ask1 = await sourcing.createRequest(t.c.owner, {
        title: `Sample request ${t.key}`,
        description: "Sample",
        variant_id: variants[0]!.id,
        quantity: 10,
        needed_by: null,
        supplier_ids: who,
      });
      for (const [i, [unit, days]] of (
        [
          [40_000, 20],
          [38_000, 30],
          [42_000, 10],
        ] as const
      ).entries())
        await sourcing.quote(acts.contactOf(who[i]!), ask1.id, {
          currency: "INR",
          unit_cost_minor: unit,
          moq: 5,
          lead_time_days: days,
          notes: "",
          valid_until: null,
        });
      const quotes = await acts.rows("quotations", { request_id: ask1.id }, "unit_cost_minor");
      t.check(
        "Quotes side by side",
        quotes.map((q) => `${rupees(q.unit_cost_minor)} in ${q.lead_time_days} days`).join("; "),
        "INR 380 in 30 days; INR 400 in 20 days; INR 420 in 10 days",
      );
      await sourcing.selectQuote(t.c.owner, quotes[1]!.id);
      const s = quotes[1]!.supplier_id,
        po = await acts.order(
          t.c,
          s,
          t.at.warehouse,
          variants.map((v) => ({ variant_id: v.id, quantity: 10, rupees: 1000 })),
          {
            terms: [
              { label: "Advance", due_when: "confirmed", due_on: null, percent_bp: 4000 },
              { label: "Balance", due_when: "inspected", due_on: null, percent_bp: 6000 },
            ],
          },
        );
      t.link(po.number, `/admin/purchase-orders/${po.id}`);
      await acts.approve(t.c, po.id);
      await acts.accept(po.id, s, "accepted");
      const open = await poOf(t, po.id);
      t.check(
        "Payment milestones",
        open.schedule.map((p: { amount_minor: number }) => rupees(p.amount_minor)).join(" and "),
        "INR 40,000 and INR 60,000",
      );
      t.check(
        "The order asks for the advance",
        [open.guide.recommendedAction, ...open.guide.secondaryActions].some((a) => a?.key === "advance"),
        true,
      );
      await acts.pay(t.c, { purchase_order_id: po.id }, 4_000_000, today(), `s02a-${po.id}`);
      const bill = await acts.billFor(t.c, po.id, today());
      await purchasing.supplierMove(acts.contactOf(s), po.id, "in_procurement", "");
      await purchasing.supplierMove(acts.contactOf(s), po.id, "ready_to_ship", "");
      const box = await acts.send(t.c, po.id, s);
      await acts.arrive(t.c, box.id);
      await acts.count(t.c, box.id, t.at.bin);
      t.check(
        "Units on the shelf",
        (await Promise.all(variants.map((v) => moves(v.id, "receipt")))).reduce((a, b) => a + b, 0),
        100,
      );
      t.check("Bill, order and goods agree", await statusOf("supplier_bills", bill.id), "matched");
      const booked = await bills.approve(t.c.owner, bill.id),
        left = booked.total_minor - booked.paid_minor - booked.credited_minor;
      t.check("Balance after the advance", rupees(left), rupees(6_000_000));
      await acts.pay(t.c, { bill_id: bill.id }, left, today(), `s02b-${bill.id}`);
      t.check("Bill at the end", await statusOf("supplier_bills", bill.id), "paid");
    },
  },
  {
    n: 3,
    title: "The same product from three suppliers",
    actor: "Procurement",
    before: "One product and three suppliers.",
    steps: [
      ["New purchase order", "Save, Approve, Send", "60 units at INR 500 from supplier A."],
      ["New purchase order", "Save, Approve, Send", "30 units at INR 550 from supplier B."],
      ["New purchase order", "Save, Approve, Send", "10 units at INR 600 from supplier C."],
      ["Inbound shipment", "Add a cost, Finalize landed cost", "Freight of $60, $30 and $10."],
    ],
    workflow: "Three orders, three shipments, one product.",
    tasks: "None left at the end.",
    stock: "100 units in three lots, each with its own cost.",
    money: "INR 52,500 in all, INR 525 on average. Freight of $100 is added after that.",
    async play(t) {
      const p = await bare(t, "S03", "split saree"),
        v = p.variants[0]!.id;
      t.link("Sample split saree", `/admin/products/${p.id}`);
      const pos = [];
      let expected = 0;
      for (const [name, quantity, price, dollars] of [
        ["Supplier A", 60, 500, 60],
        ["Supplier B", 30, 550, 30],
        ["Supplier C", 10, 600, 10],
      ] as const) {
        const s = await vendor(t, name),
          po = await acts.order(t.c, s, t.at.warehouse, [{ variant_id: v, quantity, rupees: price }]);
        pos.push(po.id);
        t.link(po.number, `/admin/purchase-orders/${po.id}`);
        await acts.approve(t.c, po.id);
        await acts.accept(po.id, s, "ready_to_ship");
        const box = await acts.send(t.c, po.id, s);
        await acts.arrive(t.c, box.id);
        await acts.count(t.c, box.id, t.at.bin);
        await acts.freight(t.c, box.id, dollars);
        await acts.landed(t.c, box.id);
        expected += toUsdMinor(quantity * price * 100, po.fx_rate) + dollars * 100;
      }
      const lines = await acts.rows("po_lines", { purchase_order_id: pos }),
        units = lines.reduce((n, l) => n + l.quantity, 0),
        cost = lines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, 0);
      t.check("Total quantity", units, 100);
      t.check("Total purchase cost", rupees(cost), "INR 52,500");
      t.check("Average purchase cost", rupees(cost / units), "INR 525");
      const lots = await acts.rows("lots", { variant_id: v });
      t.check("Lots with their own cost", lots.length, 3);
      const landedLines = await acts.rows("landed_cost_lines", { variant_id: v });
      t.check(
        "Landed cost with freight",
        formatMoney(
          landedLines.reduce((n, l) => n + l.total_minor, 0),
          "USD",
        ),
        formatMoney(expected, "USD"),
      );
      t.check(
        "Freight inside it",
        formatMoney(
          landedLines.reduce((n, l) => n + l.expenses_minor, 0),
          "USD",
        ),
        "$100.00",
      );
    },
  },
  {
    n: 4,
    title: "Partial delivery and damaged goods",
    actor: "Warehouse, then procurement",
    before: "An order of 100 units is on its way.",
    steps: [
      ["Inbound shipment", "Count the goods", "95 accepted, 3 damaged, 2 missing."],
      ["Purchase order, Disputes", "Open a dispute", "3 damaged units, then 2 missing units."],
    ],
    workflow: "The shipment is inspected. The order asks for a dispute.",
    tasks: "A dispute is asked for the 5 units that are not in order.",
    stock: "95 units can be sold. The 3 damaged ones never become stock.",
    money: "Nothing is refused or credited until the dispute is answered.",
    async play(t) {
      const p = await bare(t, "S04", "partly broken saree"),
        v = p.variants[0]!.id,
        s = await vendor(t, "Partial"),
        po = await acts.order(t.c, s, t.at.warehouse, [{ variant_id: v, quantity: 100, rupees: 500 }]);
      t.link(po.number, `/admin/purchase-orders/${po.id}`);
      await acts.approve(t.c, po.id);
      await acts.accept(po.id, s, "ready_to_ship");
      const box = await acts.send(t.c, po.id, s);
      await acts.arrive(t.c, box.id);
      await acts.count(t.c, box.id, t.at.bin, () => ({
        accepted: 95,
        damaged: 3,
        missing: 2,
        note: "Sample: box was wet",
      }));
      const [line] = await acts.rows("po_lines", { purchase_order_id: po.id });
      t.check("Units that arrived", line!.accepted + line!.damaged, 98);
      t.check("Units that can be sold", (await stockOf(v, t.at.warehouse)).free, 95);
      t.check("Damaged units kept out of stock", line!.damaged, 3);
      t.check("Units still missing", line!.missing, 2);
      const g = (await poOf(t, po.id)).guide,
        task = [g.recommendedAction, ...g.secondaryActions].find((a) => a?.key === "dispute");
      t.check(
        "The order asks for a dispute",
        task?.reason ?? "no",
        "5 units came damaged, rejected or missing, and nobody told the supplier yet.",
      );
      const [counted] = await acts.rows("receipt_lines", { po_line_id: line!.id });
      for (const [reason, quantity] of [
        ["damaged", 3],
        ["missing", 2],
      ] as const)
        await disputes.open(
          t.c.helper,
          pv.dispute.parse({
            po_line_id: line!.id,
            receipt_line_id: counted!.id,
            reason,
            quantity,
            amount_minor: null,
            note: "Sample",
          }),
        );
      t.check(
        "Disputes open",
        (await acts.rows("supplier_disputes", { purchase_order_id: po.id, status: "open" }))
          .map((d) => d.quantity)
          .sort()
          .join(" and "),
        "2 and 3",
      );
      const after = (await poOf(t, po.id)).guide;
      t.check("What the order asks for then", after.recommendedAction?.label.split(" ")[0] ?? "nothing", "Settle");
    },
  },
  {
    n: 5,
    title: "A new saree on the website",
    actor: "Owner, then a customer who is not signed in",
    before: "The saree category and its choices.",
    steps: [
      ["New product", "Save draft", "Silk saree in green, blue and maroon."],
      ["Product, Photos", "Upload", "A picture for each color."],
      ["Product, Prices and stock", "Save", "$89.99 and 4 of each color."],
      ["Product, Review", "Approve and publish", ""],
      ["Website, Product page", "Add to cart", "Blue."],
    ],
    workflow: "Draft, checklist, published.",
    tasks: "The checklist is empty before it can be published.",
    stock: "12 units, 4 of each color.",
    money: "No sale yet.",
    async play(t) {
      const p = await make(
          t,
          sample("S05", `Aarohi silk saree ${t.key}`, {
            colors: ["green", "blue", "maroon"],
            stock: 12,
            price: 8999,
            collections: ["festive-collection"],
          }),
        ),
        row = await acts.need(acts.row("products", { id: p.id }), "The product");
      t.link(row.name, `/admin/products/${p.id}`);
      t.link("Its page on the website", `/products/${row.slug}`);
      const page = await site.product(row.slug!);
      if (!("variants" in page)) throw new Error("The product page is not there.");
      t.check("Name on the page", page.name, `Aarohi silk saree ${t.key}`);
      t.check(
        "Colors to choose",
        page.options
          .flatMap((o) => o.choices.map((x) => x.label))
          .sort()
          .join(", "),
        "Blue, Green, Maroon",
      );
      t.check("Pictures", page.images.length, 3);
      t.check("Every color can be bought", page.variants.map((v) => v.buy).join(", "), "ok, ok, ok");
      t.check("Found in the list of sarees", (await searchCatalogPages("category=sarees")).includes(p.id), true);
      t.check(
        "Found with the filters color and collection",
        (await searchCatalogPages("f.color=red&collection=festive-collection")).includes(p.id),
        true,
      );
      const blue = page.variants.find((v) => v.options.color === "blue")!,
        c = await checkout.cart([{ variant_id: blue.id, quantity: 1 }]);
      t.check("Blue in the cart", c.ready ? formatMoney(c.subtotal_minor, "USD") : "refused", "$89.99");
    },
  },
  {
    n: 6,
    title: "A customer buys four things",
    actor: "Customer who is not signed in",
    before: "A silk saree at $79.99, jhumkas at $14.99 and a potli bag at $22.99.",
    steps: [
      ["Website, Cart", "Go to payment", "1 saree, 2 jhumkas, 1 potli bag."],
      ["Practice checkout", "Pay", "Name, address and email address. No real card."],
      ["Orders", "Open the order", ""],
    ],
    workflow: "Cart, checkout, payment, order.",
    tasks: "The order waits to be picked.",
    stock: "4 units are held and leave the shelf only when they are shipped.",
    money: "Subtotal of $132.96. The payment is simulated.",
    async play(t) {
      const saree = await make(t, sample("S06A", "Emerald Green Silk Saree", { price: 7999, stock: 3 })),
        jhumka = await make(
          t,
          sample("S06B", "Antique Finish Jhumkas", {
            category: "earrings",
            price: 1499,
            stock: 5,
            shape: "earrings",
            details: { material: "alloy" },
          }),
        ),
        potli = await make(
          t,
          sample("S06C", "Handmade Potli Bag", {
            category: "potli-bags",
            price: 2299,
            stock: 3,
            shape: "potli",
            details: { material: "silk" },
          }),
        );
      const [a, b, d] = [saree, jhumka, potli].map((p) => p.variants[0]!),
        before = await stockOf(b!.id, t.at.warehouse);
      const { checkout: opened, order } = await buy(shopper(t, 1, "Anita"), [
        { id: a!.id, quantity: 1, price: 7999 },
        { id: b!.id, quantity: 2, price: 1499 },
        { id: d!.id, quantity: 1, price: 2299 },
      ]);
      t.link(order.number, `/admin/orders/${order.id}`);
      t.check("Subtotal", formatMoney(opened.subtotal_minor, "USD"), "$132.96");
      t.check("Subtotal on the order", formatMoney(order.subtotal_minor, "USD"), "$132.96");
      t.check("Order", `${order.status}, ${order.payment_status}`, "payment_confirmed, paid");
      const after = await stockOf(b!.id, t.at.warehouse);
      t.check("Jhumkas held for the order", after.reserved - before.reserved, 2);
      t.check("Jhumkas still on the shelf", after.on_hand, before.on_hand);
      const file = await orderOf(t, order.id);
      t.check("Next step on the order", file.guide.recommendedAction?.label ?? "none", "Start picking");
      t.check("The customer can follow the order", Boolean((await linkOfCheckout(opened.id)).token), true);
      t.check(
        "A confirmation was written, and not sent because this is sample data",
        (
          await acts.rows(
            "outbox",
            { destination: "email", status: ["pending", "delivered", "processing"] },
            "created_at",
          )
        ).filter((m) => JSON.stringify(m.payload).includes(t.key)).length,
        0,
      );
    },
  },
  {
    n: 7,
    title: "Daily order fulfillment",
    actor: "Warehouse",
    before: "A paid order of 2 units.",
    steps: [
      ["Orders, Needs picking", "Start picking", ""],
      ["Order", "Everything is picked", ""],
      ["Order, Parcels", "Pack", "2 units, then the parcel's weight."],
      ["Order, Parcels", "Mark shipped", "Carrier and tracking number of a sample label."],
      ["Order, Parcels", "Mark delivered", ""],
    ],
    workflow: "Paid, picking, packing, ready to ship, shipped, delivered.",
    tasks: "Each step offers the next one.",
    stock: "2 units leave when the parcel is shipped.",
    money: "The cost of the 2 units is written down when they are shipped.",
    async play(t) {
      const p = await make(t, sample("S07", "Everyday saree", { stock: 6 })),
        v = p.variants[0]!,
        { order } = await buy(shopper(t, 2, "Ravi"), [{ id: v.id, quantity: 2, price: 4999 }]);
      t.link(order.number, `/admin/orders/${order.id}`);
      const next: string[] = [];
      const say = async () => next.push((await orderOf(t, order.id)).guide.recommendedAction?.key ?? "none");
      await say();
      t.check("Where to pick it", ((await orderOf(t, order.id)).bins ?? []).length > 0, true);
      await orders.step(t.c.helper, order.id, "picking", "");
      await say();
      await orders.step(t.c.helper, order.id, "packing", "");
      await say();
      const [line] = await acts.rows("order_lines", { order_id: order.id }),
        parcel = await orders.pack(t.c.helper, order.id, { lines: [{ order_line_id: line!.id, quantity: 2 }] });
      await say();
      t.check("Shelf before it is shipped", (await stockOf(v.id, t.at.warehouse)).on_hand, 6);
      await orders.ship(t.c.helper, parcel.id, {
        carrier: "Sample Post",
        tracking_number: `SAMPLE-${parcel.number}`,
        tracking_url: "",
        shipping_cost_minor: 540,
      });
      t.check("Order after shipping", await statusOf("orders", order.id), "shipped");
      await orders.deliver(t.c.helper, parcel.id);
      t.check(
        "A next step was offered each time",
        next.every((x) => x !== "none") && new Set(next).size === next.length,
        true,
      );
      t.check("Order at the end", await statusOf("orders", order.id), "delivered");
      t.check(
        "Steps in its history",
        (await acts.rows("status_history", { entity_type: "order", entity_id: order.id }, "created_at"))
          .map((h) => h.to_status)
          .filter((x) => x !== "received" && x !== "payment_pending")
          .join(", "),
        "payment_confirmed, picking, packing, ready_to_ship, shipped, delivered",
      );
      t.check("Shelf at the end", await stockOf(v.id, t.at.warehouse), { on_hand: 4, reserved: 0, free: 4 });
      t.check("Stock history", await moves(v.id, "sale"), -2);
      t.check(
        "Cost of the goods",
        formatMoney(await events("order.fulfilled", [parcel.id]), "USD"),
        formatMoney(2 * acts.landedCents(1000), "USD"),
      );
    },
  },
  {
    n: 8,
    title: "A customer cancels before dispatch",
    actor: "Customer, then sales",
    before: "A paid order that is not packed.",
    steps: [["Order", "Cancel the order", "Reason: ordered twice."]],
    workflow: "Paid, cancelled.",
    tasks: "The order no longer waits to be picked.",
    stock: "The unit that was held can be sold again.",
    money: "All of the money is refunded, in the practice payment only.",
    async play(t) {
      const p = await make(t, sample("S08", "Cancelled saree", { stock: 4 })),
        v = p.variants[0]!,
        { order } = await buy(shopper(t, 3, "Meera"), [{ id: v.id, quantity: 1, price: 4999 }]);
      t.link(order.number, `/admin/orders/${order.id}`);
      t.check("Held before", (await stockOf(v.id, t.at.warehouse)).reserved, 1);
      const packer: Actor = { ...SYSTEM, system: false, roles: ["warehouse"], label: "Sample packer" };
      t.check(
        "Someone from the warehouse cannot cancel",
        (await refusal(() => orders.requestCancel(packer, order.id, ""))) !== "allowed",
        true,
      );
      await orders.requestCancel(t.c.owner, order.id, "Sample: ordered twice");
      const o = await acts.need(acts.row("orders", { id: order.id }), "The order");
      t.check("Order", `${o.status}, ${o.payment_status}`, "cancelled, refunded");
      t.check("Shelf", await stockOf(v.id, t.at.warehouse), { on_hand: 4, reserved: 0, free: 4 });
      const back = await acts.rows("refunds", { order_id: order.id, status: "completed" });
      t.check(
        "Refunded",
        formatMoney(
          back.reduce((n, r) => n + r.amount_minor, 0),
          "USD",
        ),
        formatMoney(order.total_minor, "USD"),
      );
      t.check(
        "Written down for Books",
        formatMoney(
          await events(
            "customer.refund.completed",
            back.map((r) => r.id),
          ),
          "USD",
        ),
        formatMoney(order.total_minor, "USD"),
      );
      t.check(
        "Who cancelled is in the history",
        (await acts.rows("audit_events", { entity_type: "order", entity_id: order.id })).some(
          (a) => a.action === "order.cancel_requested",
        ),
        true,
      );
    },
  },
  {
    n: 9,
    title: "A customer returns a product",
    actor: "Customer, then warehouse, then finance",
    before: "Two delivered orders.",
    steps: [
      ["Order, Returns", "Open a return", "Reason and units."],
      ["Order, Returns", "Approve, Mark received", ""],
      ["Order, Returns", "Inspect", "One can be sold again, one is damaged."],
      ["Order, Refunds", "Refund", "The price of the product."],
    ],
    workflow: "Requested, approved, received, inspected, refunded.",
    tasks: "The order asks for each step of the return.",
    stock: "The good unit goes back on the shelf. The damaged one does not.",
    money: "$49.99 is refunded for each, in the practice payment only.",
    async play(t) {
      const p = await make(t, sample("S09", "Returned saree", { stock: 6 })),
        v = p.variants[0]!;
      for (const [i, damaged] of [false, true].entries()) {
        const { order } = await buy(shopper(t, 4 + i, i ? "Suresh" : "Kavya"), [
          { id: v.id, quantity: 1, price: 4999 },
        ]);
        t.link(order.number, `/admin/orders/${order.id}`);
        await acts.fulfil(t.c, order.id, "delivered");
        const before = (await stockOf(v.id, t.at.warehouse)).on_hand,
          back = await acts.takeBack(t.c, order.id, t.at.bin, {
            reason: damaged ? "Sample: arrived torn" : "Sample: color is different",
            until: "refunded",
            damaged,
          }),
          r = await acts.need(acts.row("customer_returns", { id: back.id }), "The return"),
          kind = damaged ? "Damaged unit" : "Good unit";
        t.check(
          `${kind}: return`,
          `${r.status}, ${r.reason}`,
          `refunded, ${damaged ? "Sample: arrived torn" : "Sample: color is different"}`,
        );
        t.check(
          `${kind}: put back on the shelf`,
          (await stockOf(v.id, t.at.warehouse)).on_hand - before,
          damaged ? 0 : 1,
        );
        const refunds = await acts.rows("refunds", { order_id: order.id, status: "completed" });
        t.check(
          `${kind}: refunded`,
          formatMoney(
            refunds.reduce((n, x) => n + x.amount_minor, 0),
            "USD",
          ),
          "$49.99",
        );
        t.check(
          `${kind}: written down for Books`,
          formatMoney(
            await events(
              "customer.refund.completed",
              refunds.map((x) => x.id),
            ),
            "USD",
          ),
          "$49.99",
        );
      }
    },
  },
  {
    n: 10,
    title: "Low stock and buying more",
    actor: "Warehouse, then procurement",
    before: "A product with 8 units, a reorder level of 5 and a usual supplier.",
    steps: [
      ["Stock", "Adjust", "5 units fewer."],
      ["Products, Low stock", "Open", ""],
      ["New purchase order", "Save, Approve, Send", "The suggested quantity from the usual supplier."],
    ],
    workflow: "Low stock, order, count, enough again.",
    tasks: "The product is in the list of low stock until more arrives.",
    stock: "8, then 3, then 18.",
    money: "An order at the usual supplier's price.",
    async play(t) {
      const s = await vendor(t, "Usual"),
        p = await make(t, sample("S10", "Running low saree", { stock: 8 }), s),
        v = p.variants[0]!;
      t.link("Sample Running low saree", `/admin/products/${p.id}`);
      const low = async () =>
        (await reads.products(t.actor, { page: 1, search: v.sku, needs: "low" } as never)).rows.length;
      t.check("In the low stock list before", await low(), 0);
      await inventory.adjust(t.c.owner, {
        idempotency_key: crypto.randomUUID(),
        variant_id: v.id,
        bin_id: t.at.bin,
        quantity: -5,
        reason: "Sample: used for a photo shoot",
        write_off: false,
        unit_cost_minor: null,
      });
      t.check("Units left", (await stockOf(v.id, t.at.warehouse)).free, 3);
      t.check("In the low stock list now", await low(), 1);
      const variant = await acts.need(acts.row("variants", { id: v.id }), "The product"),
        usual = await acts.need(acts.row("products", { id: p.id }), "The product"),
        price = await acts.need(
          acts.row("supplier_products", { variant_id: v.id, supplier_id: s }),
          "The supplier's price",
        );
      t.check("Suggested quantity", variant.reorder_quantity, 15);
      t.check("Usual supplier", usual.default_supplier_id, s);
      const po = await acts.order(t.c, s, t.at.warehouse, [
        { variant_id: v.id, quantity: variant.reorder_quantity, rupees: price.unit_cost_minor / 100 },
      ]);
      t.link(po.number, `/admin/purchase-orders/${po.id}`);
      await acts.approve(t.c, po.id);
      await acts.accept(po.id, s, "ready_to_ship");
      const box = await acts.send(t.c, po.id, s);
      await acts.arrive(t.c, box.id);
      await acts.count(t.c, box.id, t.at.bin);
      t.check("Units after the new goods", (await stockOf(v.id, t.at.warehouse)).free, 18);
      t.check("In the low stock list at the end", await low(), 0);
    },
  },
  {
    n: 11,
    title: "Two customers want the last one",
    actor: "Two customers at the same moment",
    before: "One unit left. Both have it in the cart and are on the payment page.",
    steps: [["Practice checkout", "Pay", "Both press it at the same time."]],
    workflow: "One order. The other customer is told before anything is charged.",
    tasks: "One order to pick.",
    stock: "0 can be sold, never fewer.",
    money: "One payment.",
    async play(t) {
      const p = await make(t, sample("S11", "Last saree", { stock: 1 })),
        v = p.variants[0]!,
        people = [shopper(t, 6, "Arjun"), shopper(t, 7, "Divya")],
        open = await Promise.all(
          people.map(() =>
            checkout.start(
              { key: crypto.randomUUID(), lines: cart([{ id: v.id, quantity: 1, price: 4999 }]) },
              "sample visitor",
            ),
          ),
        ),
        paid = await Promise.allSettled(
          open.map((o, i) => checkout.practicePay(o.id, payment(people[i]!), "sample visitor")),
        ),
        no = paid.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
      t.check("Payments that went through", paid.filter((r) => r.status === "fulfilled").length, 1);
      t.check(
        "What the other customer reads",
        String(no?.reason?.message ?? "nothing"),
        "Last saree is sold out. Nothing was charged.",
      );
      const lines = await acts.rows("order_lines", { variant_id: v.id });
      t.check("Orders", lines.length, 1);
      t.link("The order", `/admin/orders/${lines[0]?.order_id ?? ""}`);
      t.check("Shelf", await stockOf(v.id, t.at.warehouse), { on_hand: 1, reserved: 1, free: 0 });
      const winner = open[paid.findIndex((r) => r.status === "fulfilled")]!;
      await checkout.practicePay(winner.id, payment(people[0]!), "sample visitor");
      t.check(
        "Pressing Pay again makes no second payment",
        (await acts.rows("order_payments", { order_id: lines[0]!.order_id })).length,
        1,
      );
    },
  },
  {
    n: 12,
    title: "Changing a product after it is published",
    actor: "Owner",
    before: "A published product with one paid order.",
    steps: [
      ["Product", "Save draft", "New price of $59.99, new description and new picture."],
      ["Product, Review", "Approve and publish", ""],
    ],
    workflow: "Published, changed, published again.",
    tasks: "The product is in the list of unpublished changes in between.",
    stock: "No change.",
    money: "The old order keeps $49.99.",
    async play(t) {
      const p = await make(t, sample("S12", `Changing saree ${t.key}`, { stock: 5 })),
        v = p.variants[0]!,
        { order } = await buy(shopper(t, 8, "Nikhil"), [{ id: v.id, quantity: 1, price: 4999 }]),
        slug = (await acts.row("products", { id: p.id }))!.slug!,
        live = async () => {
          const x = await site.product(slug);
          if (!("variants" in x)) throw new Error("The page is gone.");
          return x;
        };
      t.link("Sample Changing saree", `/admin/products/${p.id}`);
      const first = await live();
      const old = (await acts.rows("product_images", { product_id: p.id }, "sort")).map((i) => ({
        document_id: i.document_id,
        alt: i.alt,
        variant_id: null,
      }));
      await products.save(t.c.owner, p.id, { description: "A new sample description." });
      await products.saveVariants(t.c.owner, p.id, {
        variants: [{ id: v.id, price_minor: 5999, price_reason: "Sample: new price" }],
      });
      await products.saveImages(t.c.owner, p.id, [
        {
          document_id: await acts.addPhoto(t.c, p.id, await draw("saree", "#6d1b2d", 3), "new.jpg"),
          alt: "New drawing",
          variant_id: null,
        },
        ...old,
      ]);
      t.check("Customers still see the old description", (await live()).description, first.description);
      await publishing.publish(t.c.owner, p.id, { note: "Sample change" });
      const now = await live();
      t.check("New price on the website", formatMoney(now.variants[0]!.price_minor!, "USD"), "$59.99");
      t.check("New description on the website", now.description, "A new sample description.");
      t.check("New picture on the website", now.images[0]!.alt, "New drawing");
      const [line] = await acts.rows("order_lines", { order_id: order.id });
      t.check("Price on the old order", formatMoney(line!.unit_price_minor, "USD"), "$49.99");
      t.check(
        "Earlier prices are kept",
        (await acts.rows("price_history", { variant_id: v.id }, "created_at"))
          .map((h) => formatMoney(h.price_minor, "USD"))
          .join(", "),
        "$49.99, $59.99",
      );
      t.check("Versions kept", (await acts.rows("publications", { entity_id: p.id })).length, 2);
    },
  },
  {
    n: 13,
    title: "Payment in three parts with a credit",
    actor: "Finance",
    before: "An order of INR 100,000: 50% when accepted, 25% when shipped, 25% after the goods are checked.",
    steps: [
      ["Purchase order, Payments", "Record a payment", "INR 50,000, then INR 25,000."],
      ["Inbound shipment", "Count the goods", "90 accepted, 10 rejected."],
      ["Bill", "Ask for a credit, Approve the credit", "INR 10,000."],
      ["Bill", "Approve", ""],
    ],
    workflow: "Advance, dispatch, count, credit, balance.",
    tasks: "The bill waits until the difference is settled.",
    stock: "90 units.",
    money: "INR 75,000 paid, INR 90,000 to pay in all, INR 15,000 left.",
    async play(t) {
      const p = await bare(t, "S13", "milestone saree"),
        v = p.variants[0]!.id,
        s = await vendor(t, "Milestone"),
        po = await acts.order(t.c, s, t.at.warehouse, [{ variant_id: v, quantity: 100, rupees: 1000 }], {
          terms: [
            ["Advance", "confirmed", 5000],
            ["On dispatch", "dispatched", 2500],
            ["After inspection", "inspected", 2500],
          ].map(([label, due_when, percent_bp]) => ({ label, due_when, due_on: null, percent_bp })),
        });
      t.link(po.number, `/admin/purchase-orders/${po.id}`);
      t.check("Order total", rupees(po.total_minor), "INR 100,000");
      await acts.approve(t.c, po.id);
      await acts.accept(po.id, s, "ready_to_ship");
      t.check(
        "Milestones",
        (await poOf(t, po.id)).schedule.map((x: { amount_minor: number }) => rupees(x.amount_minor)).join(", "),
        "INR 50,000, INR 25,000, INR 25,000",
      );
      await acts.pay(t.c, { purchase_order_id: po.id }, 5_000_000, today(), `s13a-${po.id}`);
      const box = await acts.send(t.c, po.id, s);
      await acts.pay(t.c, { purchase_order_id: po.id }, 2_500_000, today(), `s13b-${po.id}`);
      const bill = await acts.billFor(t.c, po.id, today());
      t.link(bill.number, `/admin/bills/${bill.id}`);
      await acts.arrive(t.c, box.id);
      await acts.count(t.c, box.id, t.at.bin, () => ({ accepted: 90, rejected: 10, note: "Sample: wrong weave" }));
      if ((await statusOf("supplier_bills", bill.id)) === "submitted") await bills.rematch(t.c.owner, bill.id);
      t.check("The bill waits for the difference", await statusOf("supplier_bills", bill.id), "on_hold");
      const [gap] = await acts.rows("match_exceptions", { bill_id: bill.id, status: "open" }),
        credit = await bills.resolve(t.c.helper, gap!.id, { resolution: "credit", note: "Sample: 10 rejected" });
      await bills.decideCredit(t.c.owner, (credit as { credit_id: string }).credit_id, true);
      const b = await bills.approve(t.c.owner, bill.id);
      t.check("Paid before", rupees(b.paid_minor), "INR 75,000");
      t.check("To pay after the credit", rupees(b.total_minor - b.credited_minor), "INR 90,000");
      t.check("Left to pay", rupees(b.total_minor - b.credited_minor - b.paid_minor), "INR 15,000");
    },
  },
  {
    n: 14,
    title: "Filters and search on the website",
    actor: "Customer who is not signed in",
    before: "Nine published products whose price, color, size and stock are known.",
    steps: [["Website, Shop", "Filters, Search", "Ten questions, each compared with the known products."]],
    workflow: "None.",
    tasks: "None.",
    stock: "No change.",
    money: "None.",
    async play(t) {
      const jewel = { shape: "earrings", details: { material: "alloy" } } as const,
        festive = { collections: ["festive-collection"] };
      const specs = [
        sample("S14A", "Green saree", { price: 7999, ...festive }),
        sample("S14B", "Grand saree", { price: 18999, colors: ["red"] }),
        sample("S14C", "Plain saree", { price: 3999, colors: ["pink"], sale: 2999 }),
        sample("S14D", "Small studs", { category: "earrings", price: 999, colors: ["gold"], ...jewel }),
        sample("S14E", "Kundan necklace", {
          category: "necklaces",
          price: 5499,
          colors: ["green"],
          ...jewel,
          ...festive,
        }),
        sample("S14F", "Cotton kurti", {
          category: "kurtis",
          price: 2999,
          sizes: ["m", "l"],
          shape: "kurti",
          ...festive,
        }),
        sample("S14G", "Rayon kurti", {
          category: "kurtis",
          price: 3999,
          sizes: ["s"],
          colors: ["blue"],
          shape: "kurti",
        }),
        sample("S14H", "Potli", {
          category: "potli-bags",
          price: 2299,
          colors: ["maroon"],
          shape: "potli",
          details: { material: "silk" },
        }),
        sample("S14I", "Sold out clutch", {
          category: "clutches",
          price: 2999,
          colors: ["black"],
          stock: 0,
          shape: "clutch",
          details: { material: "silk" },
        }),
      ];
      const made: { s: SampleProduct; p: acts.MadeProduct }[] = [];
      for (const s of specs) made.push({ s, p: await make(t, s) });
      const now = (s: SampleProduct) => s.sale || s.price,
        jewellery = ["earrings", "necklaces"],
        bags = ["potli-bags", "clutches"];
      const ask14: [string, string, (s: SampleProduct) => boolean][] = [
        ["Sarees below $80", "category=sarees&max=8000", (s) => s.category === "sarees" && now(s) <= 8000],
        ["Jewellery below $25", "category=jewellery&max=2500", (s) => jewellery.includes(s.category) && now(s) <= 2500],
        ["Green and in stock", "f.color=green&stock=1", (s) => s.colors.includes("green") && s.stock > 0],
        ["Clothing in size M", "category=womens-ethnic-wear&f.size=m", (s) => s.sizes.includes("m")],
        ["Festive collection", "collection=festive-collection", (s) => s.collections.length > 0],
        ["On sale", "sale=1", (s) => s.sale > 0],
        ["Accessories in stock", "category=accessories&stock=1", (s) => bags.includes(s.category) && s.stock > 0],
        ["From $20 to $50", "min=2000&max=5000", (s) => now(s) >= 2000 && now(s) <= 5000],
        [
          "Green, festive and below $60",
          "f.color=green&collection=festive-collection&max=6000",
          (s) => s.colors.includes("green") && s.collections.length > 0 && now(s) <= 6000,
        ],
      ];
      const names = (ids: string[]) =>
        made
          .filter((m) => ids.includes(m.p.id))
          .map((m) => m.s.name)
          .sort()
          .join(", ") || "none";
      for (const [what, query, rule] of ask14)
        t.check(
          what,
          names(await searchCatalogPages(query)),
          made
            .filter((m) => rule(m.s))
            .map((m) => m.s.name)
            .sort()
            .join(", ") || "none",
        );
      const sku = made[4]!.p.variants[0]!.sku;
      t.check(`Search for ${sku}`, names(await searchCatalogPages(`q=${encodeURIComponent(sku)}`)), "Kundan necklace");
    },
  },
  {
    n: 15,
    title: "End of the day: everything adds up",
    actor: "Finance",
    before: "Everything in this database so far.",
    steps: [["Reports, Business readiness", "Check finance", "Each total is worked out from two different records."]],
    workflow: "None.",
    tasks: "None.",
    stock: "Closing stock equals every movement added up.",
    money: "Every total for Books equals the total of the records behind it.",
    async play(t) {
      const { list, wait } = await ask(async (tx) => ({ list: await facts.totals(tx), wait: await facts.waiting(tx) }));
      for (const x of list) {
        const show = (n: number) =>
          x.unit === "money"
            ? formatMoney(n, "USD").replace("$", x.label.includes("own currency") ? "" : "$")
            : String(n);
        t.check(`${x.label}: ${x.from} and ${x.also}`, show(x.a), show(x.b));
      }
      const all = {
          from: "2000-01-01",
          to: addDays(today(), 1),
          category: null,
          product: null,
          supplier: null,
          warehouse: null,
          timezone: "UTC",
        },
        cards = (await reads.dashboard(t.actor, all)).figures,
        rows = (await reads.report(t.actor, all)).profit,
        listed = rows.reduce((n, r) => n + r.sales - r.cogs, 0);
      // The report rounds each product to a cent, so a few cents of difference are rounding.
      t.check(
        "Gross profit: the dashboard and the report by product",
        Math.abs((cards.gross_profit ?? 0) - listed) <= rows.length ? "agree" : `${cards.gross_profit} and ${listed}`,
        "agree",
      );
      t.check("Failed messages to other systems", wait.failed, 0);
      t.check("Financial events that are neither sent nor waiting", wait.stuck, 0);
    },
  },
];
