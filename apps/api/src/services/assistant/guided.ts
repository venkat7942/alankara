import type { Part } from "@alankara/shared/dto/assistant";
import { addDays, today } from "@alankara/shared/utilities/dates";
import * as drafts from "@/services/drafts";
import * as reads from "@/services/reads";
import * as config from "@/services/config";
import { AppError, invalid } from "@/utilities/errors";
import {
  cash,
  cents,
  chooseVariant,
  day,
  pickBill,
  pickBin,
  pickCategory,
  pickProduct,
  pickPurchaseOrder,
  pickShipment,
  pickSupplier,
  same,
  Unclear,
  type Action,
  type Prepared,
  type Talk,
} from "./kit";
import { actionOf } from "./registry";

/**
 * A job done by question and answer, without an AI service. Fixed rules recognise the job, then one question follows the
 * other. The answers go through the same actions, checks and cards as those of the model; nothing here changes a record.
 */
type Option = { label: string; say: string };
/** What an answer stands for, and how it is shown again. Null when the question was skipped. */
type Value = string | null;
type Answers = Record<string, Value | undefined>;
type Step = {
  key: string;
  ask: string;
  /** What the answer is called above the next question. Without it the answer is not listed. */
  label?: string;
  as?: "number" | "money" | "date" | "pick";
  options?: (t: Talk, a: Answers) => Promise<Option[]> | Option[];
  /** Turns the words into a record, or says that there is none. */
  find?: (t: Talk, said: string) => Promise<{ id: string; label: string }>;
  /** The word on the button that leaves this out. */
  skip?: string;
  /** Answers itself when there is only one possibility. */
  alone?: (t: Talk) => Promise<{ id: string; label: string } | null>;
};
type Flow = {
  action: string;
  title: string;
  /** How it is offered when nothing was understood. */
  offer: string;
  /** What the sentence already answers, or null when it is about something else. */
  hears: (text: string) => Partial<Record<string, string>> | null;
  steps: (a: Answers) => Step[];
  input: (a: Answers) => Record<string, unknown>;
  /** The step form that shows the same unfinished work. */
  form?: string;
};
/** Where a job stands. Kept with the answer that asked the question. */
export type Job = {
  flow: string;
  said: [key: string, value: Value, shown: string][];
  heard: Record<string, string>;
  draft?: string;
};
export type Turned = { parts: Part[]; job?: Job; ready?: { action: Action; input: Record<string, unknown> } };

const say = (...all: string[]): Option[] => all.map((x) => ({ label: x, say: x }));
const YES_NO = say("Yes", "No"),
  yes = (v: Value | undefined) => v === "Yes";
const clean = (v: string | undefined) =>
  (v ?? "")
    .replace(/^[\s"'“”‘’:,=-]+|[\s"'“”‘’.,!]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 200);
/** The name in “Add shop name as Havi”, “New supplier: Havi”, “Add Havi shop”. */
function named(text: string, nouns: string): string {
  const rest = new RegExp(`\\b(?:${nouns})\\b(.*)$`, "is").exec(text)?.[1]?.trim() ?? "",
    given =
      /^(?:'?s\s+)?(?:name\b\s*)?(?:(?:as|is|called|named)\b|[:=-])\s*(.+)$/is.exec(rest) ??
      /^name\s+(.+)$/is.exec(rest);
  if (given) return clean(given[1]);
  if (rest && !/^[.!?]*$/.test(rest))
    return rest.split(/\s+/).length <= 5 &&
      !/^(to|for|in|into|with|and|from|on|at|please|now|details|details?|list)\b/i.test(rest)
      ? clean(rest)
      : "";
  return clean(
    new RegExp(
      `\\b(?:add(?:ed)?|created?|new|register(?:ed)?|saved?)\\s+(?:(?:a|an|the|my|new|one|another|product)\\b\\s*)*(.*?)\\s*\\b(?:${nouns})\\b`,
      "i",
    ).exec(text)?.[1],
  );
}
const MAKES = "\\b(?:add(?:ed)?|created?|new|register(?:ed)?|saved?|make|place|raise|prepare|enter|record)\\b",
  about = (text: string, nouns: string) => new RegExp(`${MAKES}.*\\b(?:${nouns})\\b`, "is").test(text);
const some = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
/** “20 sarees for INR 1500 each and 5 bells at 250 each”. A price counts only when it is said to be for one. */
function goodsIn(text: string): Record<string, string> {
  const out: Record<string, string> = {},
    pieces = text.split(/\s*(?:,(?!\d{3}\b)|;|\band\b|\bfrom\b)\s*/i);
  let n = 0;
  for (const p of pieces) {
    const m =
      /\b(\d[\d,]*)\s*(?:x|pieces? of|pcs(?: of)?|units? of)?\s+(\p{L}[\p{L}\p{M}\s'-]*?)(?=\s+(?:for|at|@|each|costing|worth|today|yesterday)\b|\s*(?:@|₹)|$)(.*)$/isu.exec(
        p,
      );
    if (!m) continue;
    const price =
      /(?:₹|\brs\.?|\binr\b)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\/-|inr\b|rs\b|rupees\b)?\s*(?:each|per\b|a piece|apiece|for one|one\b)/i.exec(
        m[3]!,
      );
    if (n) out[`more.${n - 1}`] = "Yes";
    out[`product.${n}`] = clean(m[2]);
    out[`quantity.${n}`] = m[1]!;
    if (price) out[`price.${n}`] = price[1]!;
    n++;
  }
  return out;
}
const placeIn = (text: string) =>
  clean(/\bfrom\s+(.+?)(?=\s+(?:for|at|on|today|yesterday|and)\b|[,.;]|$)/i.exec(text)?.[1]);
const dayIn = (text: string) => /\b(today|yesterday)\b/i.exec(text)?.[1] ?? "";

/** A record, or a new one with that name. A name that is only close to a known one is asked about, never assumed. */
const NEW = "New: ";
async function orNew<T>(
  said: string,
  pick: (said: string) => Promise<T>,
  of: (row: T) => { id: string; label: string; names: string[] },
) {
  const fresh = said.startsWith(NEW) ? said.slice(NEW.length) : "",
    name = fresh || said,
    asNew = { id: NEW + name, label: `${name} (new)` };
  if (fresh) return asNew;
  try {
    const r = of(await pick(said));
    if (r.id === said || r.names.some((n) => same(n, said))) return r;
    throw new Unclear(`Do you mean ${r.label}?`, [{ label: r.label, say: r.label }]);
  } catch (e) {
    if (e instanceof Unclear)
      throw new Unclear(e.message, [...e.options, { label: `A new one: ${name}`, say: NEW + name }]);
    if (e instanceof AppError && e.code === "not_found") return asNew;
    throw e;
  }
}
const isNew = (v: Value | undefined) => Boolean(v?.startsWith(NEW)),
  nameOf = (v: Value | undefined) => (isNew(v) ? v!.slice(NEW.length) : (v ?? undefined));
const supplierOf = (t: Talk, said: string) => pickSupplier(t, said).then((s) => ({ id: s.id, label: s.name }));
const suppliers = async (t: Talk) =>
  (await reads.options(t.actor)).suppliers.slice(0, 6).map((s) => ({ label: s.name, say: s.name }));
type Variant = Awaited<ReturnType<typeof reads.options>>["variants"][number];
const known = (v: Variant) => ({ id: v.id, label: v.label, names: [v.sku, v.label, v.label.slice(v.sku.length + 2)] });
const products = async (t: Talk) =>
  (await reads.options(t.actor)).variants.slice(0, 5).map((v) => ({ label: v.label, say: v.label }));
const variantOf = async (t: Talk, said: string) => known(chooseVariant((await reads.options(t.actor)).variants, said));

/** Product, how many and the price of one, for as many products as there are. */
function goods(a: Answers, verb: string, fresh: boolean): Step[] {
  const out: Step[] = [];
  for (let i = 0; i < 50; i++) {
    out.push(
      {
        key: `product.${i}`,
        ask: i ? "Which product comes next?" : `Which product ${verb}?`,
        label: i ? `Product ${i + 1}` : "Product",
        options: products,
        find: fresh
          ? async (t, s) => orNew(s, async (x) => chooseVariant((await reads.options(t.actor)).variants, x), known)
          : variantOf,
      },
      { key: `quantity.${i}`, ask: "How many?", label: "How many", as: "number" },
      { key: `price.${i}`, ask: "What does one cost, in rupees?", label: "Price of one", as: "money" },
      { key: `more.${i}`, ask: "Is there another product?", as: "pick", options: () => YES_NO },
    );
    if (!yes(a[`more.${i}`])) break;
  }
  return out;
}
const items = (a: Answers) =>
  Array.from({ length: 50 }, (_, i) => i)
    .filter((i) => a[`product.${i}`])
    .map((i) => ({
      product: nameOf(a[`product.${i}`]),
      ...(isNew(a[`product.${i}`]) ? { is_new: true } : {}),
      quantity: a[`quantity.${i}`] ? Number(a[`quantity.${i}`]) : undefined,
      unit_price: a[`price.${i}`] ?? undefined,
    }));
const DAYS = () => say("Today", "Yesterday"),
  WAYS = () => say("UPI", "Bank transfer", "Cash", "Card");
const total = (a: Answers) =>
  items(a).reduce((n, x) => n + (x.quantity ?? 0) * (x.unit_price ? cents(x.unit_price) : 0), 0) +
  (a.tax ? cents(a.tax) : 0);

export const FLOWS: Flow[] = [
  {
    action: "create_direct_purchase",
    title: "Record a purchase",
    offer: "Record a direct purchase",
    form: "/admin/purchase-orders/quick",
    hears: (x) =>
      /\b(bought|purchased|konnanu|konnam|konna)\b/i.test(x) ||
      (about(x, "purchases?") && !/\b(orders?|prices?)\b/i.test(x))
        ? some({ supplier: placeIn(x), on: dayIn(x), ...(/\$|\busd\b|\bdollars?\b/i.test(x) ? {} : goodsIn(x)) })
        : null,
    steps: (a) => [
      {
        key: "supplier",
        ask: "Where did you buy it? Choose a supplier, or write the name of the shop.",
        label: "Bought from",
        options: suppliers,
        find: (t, s) =>
          orNew(
            s,
            (x) => pickSupplier(t, x),
            (r) => ({ id: r.id, label: r.name, names: [r.name] }),
          ),
      },
      ...goods(a, "did you buy", true),
      { key: "on", ask: "When did you buy it?", label: "Bought on", as: "date", options: DAYS },
      { key: "bill", ask: "What is the number on the bill?", label: "Bill number", skip: "No bill number" },
      { key: "tax", ask: "How much tax is on the bill, in rupees?", label: "Tax", as: "money", skip: "No tax" },
      { key: "paid", ask: "Have you already paid for it?", as: "pick", options: () => YES_NO },
      ...(yes(a.paid)
        ? ([
            {
              key: "amount",
              ask: "How much did you pay, in rupees?",
              label: "Paid",
              as: "money",
              options: (_t, b) => [{ label: `All of it, ${cash(total(b), "INR")}`, say: (total(b) / 100).toFixed(2) }],
            },
            { key: "way", ask: "How did you pay?", label: "Paid with", options: WAYS },
            {
              key: "reference",
              ask: "What is the payment reference, such as the UPI or receipt number?",
              label: "Payment reference",
            },
          ] satisfies Step[])
        : []),
      { key: "carried", ask: "Does somebody carry the goods in their luggage?", as: "pick", options: () => YES_NO },
      ...(yes(a.carried) ? [{ key: "carrier", ask: "Who carries them?", label: "Carried by" }] : []),
    ],
    input: (a) => ({
      supplier: nameOf(a.supplier),
      supplier_is_new: isNew(a.supplier) || undefined,
      items: items(a).length ? items(a) : undefined,
      currency: "INR",
      invoice_date: a.on,
      invoice_number: a.bill,
      tax: a.tax,
      paid_amount: a.amount,
      paid_with: a.way,
      payment_reference: a.reference,
      paid_on: yes(a.paid) ? a.on : undefined,
      carried_by: a.carrier,
    }),
  },
  {
    action: "create_purchase_order",
    title: "Create a purchase order",
    offer: "Create a purchase order",
    form: "/admin/purchase-orders/new",
    hears: (x) =>
      about(x, "purchase orders?|po") || /^\s*order\s+\d/i.test(x)
        ? some({ supplier: placeIn(x), ...goodsIn(x) })
        : null,
    steps: (a) => [
      {
        key: "supplier",
        ask: "Which supplier do you order from?",
        label: "Supplier",
        options: suppliers,
        find: supplierOf,
      },
      ...goods(a, "do you order", false),
      { key: "ships", ask: "When should it ship?", label: "Ships", as: "date", skip: "Not known yet" },
      { key: "notes", ask: "Is there a note for the supplier?", label: "Notes", skip: "No note" },
    ],
    input: (a) => ({
      supplier: a.supplier,
      items: items(a).length ? items(a) : undefined,
      currency: "INR",
      expected_ship_date: a.ships,
      notes: a.notes,
    }),
  },
  {
    action: "create_shipment",
    title: "Add a shipment",
    offer: "Add a shipment",
    form: "/admin/shipments/new",
    hears: (x) => (about(x, "shipments?") && !/\btracking\b/i.test(x) ? {} : null),
    steps: (a) => [
      {
        key: "order",
        ask: "Which purchase order do the goods belong to?",
        label: "Purchase order",
        options: async (t) =>
          [...new Set((await reads.shippable(t.actor)).map((l) => l.number))]
            .slice(0, 6)
            .map((n) => ({ label: n, say: n })),
        find: (t, s) => pickPurchaseOrder(t, s).then((o) => ({ id: o.id, label: `${o.number}, ${o.supplier_name}` })),
      },
      { key: "carried", ask: "Does somebody carry the goods in their luggage?", as: "pick", options: () => YES_NO },
      ...(yes(a.carried)
        ? [{ key: "carrier", ask: "Who carries them?", label: "Carried by" }]
        : [
            {
              key: "company",
              ask: "Which company brings them?",
              label: "Carrier",
              options: () => say("DHL", "FedEx", "UPS", "India Post"),
              skip: "Not known yet",
            },
            { key: "tracking", ask: "What is the tracking number?", label: "Tracking number", skip: "Not known yet" },
          ]),
      { key: "expected", ask: "When should they arrive?", label: "Expected", as: "date", skip: "Not known yet" },
    ],
    input: (a) => ({
      purchase_orders: a.order ? [a.order] : undefined,
      carried_by: a.carrier,
      carrier: a.company,
      tracking_number: a.tracking,
      expected_on: a.expected,
    }),
  },
  {
    action: "update_shipment",
    title: "Update a shipment",
    offer: "Add tracking information",
    hears: (x) => (about(x, "tracking") && !/\border\b/i.test(x) ? {} : null),
    steps: () => [
      {
        key: "shipment",
        ask: "Which shipment is it?",
        label: "Shipment",
        options: async (t) =>
          (await reads.shipments(t.actor, { search: "" })).rows
            .slice(0, 6)
            .map((h) => ({ label: `${h.number}, ${h.supplier_name}`, say: h.number })),
        find: (t, s) => pickShipment(t, s).then((h) => ({ id: h.id, label: `${h.number}, ${h.supplier_name}` })),
      },
      {
        key: "company",
        ask: "Which company brings it?",
        label: "Carrier",
        options: () => say("DHL", "FedEx", "UPS", "India Post"),
        skip: "Leave as it is",
      },
      { key: "tracking", ask: "What is the tracking number?", label: "Tracking number" },
    ],
    input: (a) => ({ shipment: a.shipment, carrier: a.company, tracking_number: a.tracking }),
  },
  {
    action: "record_supplier_payment",
    title: "Write down a payment",
    offer: "Record an existing advance payment",
    hears: (x) => (/\bpaid\b/i.test(x) || about(x, "payments?|advance") ? some({ on: dayIn(x) }) : null),
    steps: () => [
      {
        key: "for",
        ask: "Which bill did you pay? For an advance, write the number of the purchase order.",
        label: "For",
        options: async (t) =>
          (await reads.bills(t.actor, { search: "" })).rows
            .filter((b) => b.status !== "paid" && b.status !== "void")
            .slice(0, 6)
            .map((b) => ({ label: `${b.number}, ${b.supplier_name}`, say: b.number })),
        find: async (t, s) => {
          try {
            const b = await pickBill(t, s);
            return { id: `bill ${b.id}`, label: `${b.number}, ${b.supplier_name}` };
          } catch (e) {
            if (!(e instanceof AppError) || e.code !== "not_found") throw e;
            const o = await pickPurchaseOrder(t, s);
            return { id: `order ${o.id}`, label: `${o.number}, ${o.supplier_name}` };
          }
        },
      },
      { key: "amount", ask: "How much did you pay, in the currency of the bill or order?", label: "Paid", as: "money" },
      { key: "way", ask: "How did you pay?", label: "Paid with", options: WAYS },
      {
        key: "reference",
        ask: "What is the payment reference, such as the UPI or receipt number?",
        label: "Payment reference",
      },
      { key: "on", ask: "When did you pay?", label: "Paid on", as: "date", options: DAYS },
    ],
    input: (a) => {
      const [kind, id] = (a.for ?? "").split(" ");
      return {
        ...(kind === "bill" ? { bill: id } : { purchase_order: id }),
        amount: a.amount,
        paid_with: a.way,
        reference: a.reference,
        paid_on: a.on,
      };
    },
  },
  {
    action: "create_category",
    title: "Add a category",
    offer: "Create a new category",
    hears: (x) => (about(x, "category|categories") ? some({ name: named(x, "category") }) : null),
    steps: () => [
      { key: "name", ask: "What is the category called?", label: "Name" },
      {
        key: "inside",
        ask: "Does it belong inside another category?",
        label: "Inside",
        options: async (t) =>
          (await config.categories(t.actor))
            .filter((c) => c.active && !c.parent_id)
            .map((c) => ({ label: c.name, say: c.name })),
        find: (t, s) => pickCategory(t, s).then((c) => ({ id: c.id, label: c.name })),
        skip: "No, a main category",
      },
    ],
    input: (a) => ({ name: a.name, inside: a.inside }),
  },
  {
    action: "adjust_stock",
    title: "Correct stock",
    offer: "Record damaged products",
    hears: (x) =>
      /\b(damaged|broken)\b/i.test(x)
        ? { what: "Damaged" }
        : about(x, "stock|inventory adjustment") || /\b(correct|adjust)\b.*\bstock\b/i.test(x)
          ? {}
          : null,
    steps: () => [
      {
        key: "what",
        ask: "What happened?",
        as: "pick",
        options: () => say("Damaged", "Found more", "Some are missing"),
        label: "What happened",
      },
      { key: "product", ask: "Which product?", label: "Product", options: products, find: variantOf },
      { key: "count", ask: "How many units?", label: "Units", as: "number" },
      {
        key: "bin",
        ask: "In which bin?",
        label: "Bin",
        options: async (t) =>
          (await reads.options(t.actor)).bins.slice(0, 8).map((b) => ({ label: b.label, say: b.label })),
        find: (t, s) => pickBin(t, s).then((b) => ({ id: b.id, label: b.label })),
        alone: (t) =>
          pickBin(t, undefined).then(
            (b) => ({ id: b.id, label: b.label }),
            (e) => {
              if (e instanceof Unclear) return null;
              throw e;
            },
          ),
      },
      { key: "reason", ask: "Why? One short sentence is enough.", label: "Why" },
    ],
    input: (a) => ({
      product: a.product,
      change: Number(a.count ?? 0) * (a.what === "Found more" ? 1 : -1),
      damaged: a.what === "Damaged",
      bin: a.bin,
      reason: a.reason,
    }),
  },
  {
    action: "set_prices",
    title: "Set a selling price",
    offer: "Set a selling price",
    hears: (x) => (/\b(set|change|update|add)\b.*\bprices?\b/i.test(x) ? {} : null),
    steps: () => [
      {
        key: "product",
        ask: "Which product?",
        label: "Product",
        options: products,
        find: async (t, s) => {
          try {
            return await variantOf(t, s);
          } catch (e) {
            // A product with several variants gets one price for all of them.
            const p = e instanceof Unclear && (await pickProduct(t, s).catch(() => null));
            if (!p) throw e;
            return { id: p.id, label: p.name };
          }
        },
      },
      { key: "price", ask: "What does it cost for customers, in US dollars?", label: "Price in dollars", as: "money" },
    ],
    input: (a) => ({ items: [{ product: a.product, price: a.price }] }),
  },
  {
    action: "update_announcement",
    title: "Change the announcement",
    offer: "Update announcement",
    hears: (x) => (/\b(announcement|announce)\b/i.test(x) ? {} : null),
    steps: () => [
      { key: "text", ask: "What should the line at the top of the website say?", label: "Text" },
      {
        key: "link",
        ask: "Where should it lead?",
        label: "Leads to",
        options: () => [{ label: "All products", say: "/shop" }],
        skip: "Nowhere",
      },
    ],
    input: (a) => ({ text: a.text, link: a.link }),
  },
  {
    action: "create_product",
    title: "Add a product",
    offer: "Add a new product",
    hears: (x) =>
      about(x, "product|item") &&
      !/\b(variants?|attributes?|fields?|images?|photos?|descriptions?|collection)\b/i.test(x)
        ? some({ name: named(x, "product|item") })
        : null,
    steps: () => [
      { key: "name", ask: "What is the product called?", label: "Name" },
      {
        key: "category",
        ask: "Which category does it belong to?",
        label: "Category",
        options: async (t) =>
          (await config.categories(t.actor))
            .filter((c) => c.active && !c.parent_id)
            .slice(0, 8)
            .map((c) => ({ label: c.name, say: c.name })),
        find: (t, s) => pickCategory(t, s).then((c) => ({ id: c.id, label: c.name })),
        skip: "Choose later",
      },
      {
        key: "price",
        ask: "What does it cost for customers, in US dollars?",
        label: "Price in dollars",
        as: "money",
        skip: "Set later",
      },
      {
        key: "short",
        ask: "How would you describe it in one sentence?",
        label: "Short description",
        skip: "Write later",
      },
    ],
    input: (a) => ({ name: a.name, category: a.category, price: a.price, short_description: a.short }),
  },
  {
    action: "create_supplier",
    title: "Add a supplier",
    offer: "Add a new supplier",
    form: "/admin/suppliers/new",
    hears: (x) => {
      if (!about(x, "suppliers?|shops?|stores?|vendors?")) return null;
      const [name, city] = named(x, "suppliers?|shops?|stores?|vendors?").split(/\s+(?:in|at)\s+/i);
      return some({ name: name ?? "", city: city ?? "" });
    },
    steps: () => [
      { key: "name", ask: "What is the shop or supplier called?", label: "Name" },
      { key: "contact", ask: "Who do you talk to there?", label: "Contact", skip: "Skip" },
      { key: "phone", ask: "What is the phone or WhatsApp number?", label: "Phone", skip: "Skip" },
      { key: "email", ask: "What is the email address?", label: "Email", skip: "Skip" },
      { key: "city", ask: "In which city is it?", label: "City", skip: "Skip" },
      { key: "gst", ask: "What is the GST number?", label: "GST number", skip: "Skip" },
    ],
    input: (a) => ({
      name: a.name,
      contact_name: a.contact,
      phone: a.phone,
      email: a.email,
      city: a.city,
      tax_registration: a.gst,
    }),
  },
];
const flowOf = (action: string) => FLOWS.find((f) => f.action === action);
/** A question or a list is never the start of a job: “Show suppliers” must not add one. */
const LOOKS =
  /^\s*(show|list|find|which|what|how|review|compare|open|why|when|where|who|is|are|do|does|did|can|give|calculate|suggest|upload)\b/i;
/** The job these words ask for. */
export function hear(text: string): Job | null {
  if (LOOKS.test(text) || /\bmultiple\b/i.test(text)) return null;
  for (const f of FLOWS) {
    const heard = f.hears(text);
    if (heard) return { flow: f.action, said: [], heard: heard as Record<string, string> };
  }
  return null;
}

const answersOf = (job: Job): Answers => Object.fromEntries(job.said.map(([k, v]) => [k, v]));
async function read(t: Talk, s: Step, words: string): Promise<{ id: string; label: string }> {
  const said = clean(words),
    plain = (v: string) => v.toLowerCase();
  if (!said) throw invalid("Write an answer, or choose one.");
  if (s.as === "pick") {
    const all = (await s.options!(t, {})).map((o) => o.say),
      hit =
        all.find((o) => plain(o) === plain(said)) ??
        (/^(y|yeah|yep|ok|okay|avunu|sure)$/i.test(said) ? all.find((o) => o === "Yes") : undefined) ??
        (/^(n|nope|ledu|none|nothing|that'?s all)$/i.test(said) ? all.find((o) => o === "No") : undefined);
    if (!hit) throw invalid(`Choose one of these: ${all.join(", ")}.`);
    return { id: hit, label: hit };
  }
  if (s.as === "number") {
    const n = /^\D*(\d[\d,]*)(?:\s*\p{L}+)?$/u.exec(said)?.[1]?.replaceAll(",", "");
    if (!n || !Number(n) || Number(n) > 1_000_000) throw invalid("Write a whole number, such as 20.");
    return { id: n, label: Number(n).toLocaleString("en-US") };
  }
  if (s.as === "money") {
    const dollars = /dollars/i.test(s.ask);
    if (
      dollars ? /₹|\b(rs|inr|rupees?)\b/i.test(said) : /in rupees/i.test(s.ask) && /\$|\b(usd|dollars?)\b/i.test(said)
    )
      throw invalid(`This amount is in ${dollars ? "US dollars" : "rupees. For another currency, use the full form"}.`);
    const n = cents(said.replace(/₹|\$|\b(rs|inr|rupees?|usd|dollars?|each)\b\.?|\/-/gi, ""));
    if (!n) throw invalid("Write an amount above zero.");
    return { id: (n / 100).toFixed(2), label: (n / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 }) };
  }
  if (s.as === "date") {
    const d = { today: today(), yesterday: addDays(today(), -1), tomorrow: addDays(today(), 1) }[plain(said)] ?? said;
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d)
      throw invalid("Choose the day in the calendar, or say today or yesterday.");
    if (d > today() && DAYS === s.options) throw invalid("That day is still to come.");
    return { id: d, label: day(d) };
  }
  if (s.key === "email" && !/^\S+@\S+\.\S+$/.test(said)) throw invalid("That is not an email address.");
  return s.find ? s.find(t, said) : { id: said, label: said };
}
const skips = (s: Step, text: string) =>
  s.skip && [s.skip, "skip", "none", "no", "later", "-"].some((x) => x.toLowerCase() === clean(text).toLowerCase());
const input = (f: Flow, job: Job) =>
  Object.fromEntries(Object.entries(f.input(answersOf(job))).filter(([, v]) => v !== undefined && v !== null));

/** Keeps the unfinished form in step with the conversation, so it can be opened and finished by hand at any time. */
async function keep(t: Talk, f: Flow, job: Job) {
  if (!f.form || !job.said.length) return;
  const a = actionOf(f.action)!,
    said = a.input.safeParse({ ...input(f, job), draft: job.draft });
  if (!said.success) return;
  const r = (await a.prepare!(t, said.data as never)) as Prepared<{ draft_id?: string }>;
  job.draft = "found" in r ? (r.found.data as { draft?: string }).draft : r.exact.draft_id;
}
async function question(t: Talk, f: Flow, job: Job, s: Step, problem = "", options?: Option[]): Promise<Turned> {
  const a = answersOf(job),
    labels = new Map(f.steps(a).map((x) => [x.key, x.label]));
  return {
    job,
    parts: [
      {
        kind: "ask",
        title: f.title,
        known: job.said.flatMap(([k, v, shown]): [string, string][] => {
          const label = labels.get(k);
          return label && v !== null ? [[label, shown]] : [];
        }),
        text: s.ask,
        input: s.as ?? "text",
        options: options ?? (await s.options?.(t, a)) ?? [],
        skip: s.skip ?? null,
        back: job.said.length > 0,
        problem,
        ...(job.draft ? { href: `${f.form}?draft=${job.draft}` } : {}),
      },
    ],
  };
}
/** Goes on with what is already known, up to the next question or the finished input. */
async function onward(t: Talk, f: Flow, job: Job): Promise<Turned> {
  for (;;) {
    const a = answersOf(job),
      s = f.steps(a).find((x) => !(x.key in a));
    if (!s) return { parts: [], ready: { action: actionOf(f.action)!, input: { ...input(f, job), draft: job.draft } } };
    const alone = await s.alone?.(t),
      heard = job.heard[s.key];
    delete job.heard[s.key];
    if (!alone && !heard) {
      await keep(t, f, job);
      return question(t, f, job, s);
    }
    const next = await answered(t, f, job, s, alone, heard ?? "");
    if (next) return next;
  }
}
/** Takes one answer. Gives the question again when it does not fit. */
async function answered(
  t: Talk,
  f: Flow,
  job: Job,
  s: Step,
  ready: { id: string; label: string } | null | undefined,
  text: string,
) {
  try {
    const v = ready ?? (await read(t, s, text));
    job.said.push([s.key, v.id, v.label]);
    return null;
  } catch (e) {
    if (e instanceof Unclear) return question(t, f, job, s, e.message, e.options);
    if (e instanceof AppError) return question(t, f, job, s, e.message);
    throw e;
  }
}
export const begin = (t: Talk, job: Job) => onward(t, flowOf(job.flow)!, job);
/** Asks the open question once more, such as after something else was looked up in between. */
export function again(t: Talk, job: Job) {
  const f = flowOf(job.flow)!,
    a = answersOf(job);
  return question(
    t,
    f,
    job,
    f.steps(a).find((x) => !(x.key in a))!,
  );
}
export async function reply(t: Talk, job: Job, text: string): Promise<Turned> {
  const f = flowOf(job.flow)!,
    word = clean(text).toLowerCase();
  if (["cancel", "stop", "quit", "start over"].includes(word))
    return {
      parts: [
        {
          kind: "notice",
          tone: "info",
          text: job.draft ? "Stopped. What you entered is kept as an unfinished form." : "Stopped. Nothing was saved.",
          ...(job.draft ? { href: `${f.form}?draft=${job.draft}`, label: "Open the form" } : {}),
        },
      ],
    };
  if (word === "back" && job.said.length) {
    const [gone] = job.said.pop()!;
    // What answers itself is not a question to go back to.
    if (
      job.said.length &&
      (await f
        .steps(answersOf(job))
        .find((x) => x.key === gone)
        ?.alone?.(t))
    )
      job.said.pop();
    // The form starts empty again and gets every answer that is left, so the one taken back is gone there too.
    if (job.draft) await drafts.save(t.actor, job.draft, { title: f.title, step: 1, data: {} });
    return onward(t, f, job);
  }
  const a = answersOf(job),
    s = f.steps(a).find((x) => !(x.key in a))!;
  if (skips(s, text)) job.said.push([s.key, null, ""]);
  else {
    const wrong = await answered(t, f, job, s, null, text);
    if (wrong) return wrong;
  }
  return onward(t, f, job);
}
