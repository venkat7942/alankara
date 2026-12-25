import { connected } from "@/config/env";
import { ask, inBatch, write } from "@/repositories/db";
import * as repo from "@/repositories/demo";
import type { DemoOptions } from "@/validators/demo";
import * as pv from "@/validators/purchasing";
import { proposal } from "@/validators/suppliers";
import type { Actor } from "@alankara/shared/types/actor";
import { daysAgo } from "@alankara/shared/utilities/dates";
import { conflict } from "@/utilities/errors";
import * as bills from "../bills";
import * as checkout from "../checkout";
import { business } from "../common";
import * as disputes from "../disputes";
import * as orders from "../orders";
import * as proposals from "../proposals";
import * as purchasing from "../purchase-orders";
import * as quick from "../quick-purchase";
import * as shipments from "../shipments";
import * as acts from "./acts";
import { makerOf, PEOPLE, PLACES, SAMPLES, SUPPLIERS, type SampleProduct } from "./catalog";

/** One small piece of work. The list depends only on the options, so a batch that stopped goes on where it was. */
export type Unit =
  | { do: "place" }
  | { do: "supplier"; n: number }
  | { do: "product"; n: number }
  | { do: "purchase"; n: number; until: Stage; bad: boolean; bill: boolean; paid: "none" | "part" | "all" }
  | { do: "quick"; n: number; until: "bought" | "moving" | "counted" }
  | { do: "dispute"; n: number }
  | { do: "proposal"; n: number }
  | { do: "sale"; n: number; end: End; ago: number }
  | { do: "declined"; n: number };
type Stage = "draft" | "approved" | "sent" | "accepted" | "making" | "moving" | "arrived" | "counted";
type End = acts.Reach | "cancelled" | "returned";
const inPrice = (o: DemoOptions) => (p: SampleProduct) =>
  (!o.categories.length || o.categories.includes(p.category)) &&
  p.price >= (o.price_min_minor ?? 0) &&
  p.price <= (o.price_max_minor ?? Infinity);
const between = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export function chosen(o: DemoOptions): SampleProduct[] {
  return SAMPLES.filter(inPrice(o))
    .slice(0, o.products)
    .map((p) => ({
      ...p,
      stock: between(p.stock, o.stock_min, o.stock_max),
      state:
        o.publication === "drafts"
          ? p.state === "live" || p.state === "off" || p.state === "soon"
            ? "ready"
            : p.state
          : o.publication === "all"
            ? "live"
            : p.state,
    }));
}
export function plan(o: DemoOptions): Unit[] {
  const units: Unit[] = [{ do: "place" }],
    list = chosen(o),
    many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
  units.push(
    ...many(o.suppliers, (n): Unit => ({ do: "supplier", n })),
    ...list.map((_, n): Unit => ({ do: "product", n })),
  );
  if (!list.length) return units;

  // Of the shipments, some are goods you carried home yourself. Bills belong first to orders whose goods were counted.
  const carried = Math.min(o.quick_purchases, Math.floor((o.shipments * 3) / 8)),
    sent = Math.min(o.purchase_orders, o.shipments - carried),
    quickCounted = Math.min(carried, Math.floor(o.receipts / 3)),
    counted = Math.min(sent, o.receipts - quickCounted),
    billed = Math.max(0, Math.min(sent, o.bills - o.quick_purchases)),
    early: Stage[] = ["draft", "sent", "making", "approved", "accepted", "draft", "sent", "making"];
  units.push(
    ...many(o.purchase_orders, (n): Unit => ({
      do: "purchase",
      n,
      until: n < counted ? "counted" : n < sent ? (n % 2 ? "arrived" : "moving") : early[(n - sent) % early.length]!,
      bad: n < Math.min(o.disputes, counted),
      bill: n < billed || (o.bills > o.quick_purchases + sent && early[(n - sent) % early.length] === "making"),
      paid: n < counted ? (["none", "part", "all", "part"] as const)[n % 4]! : "none",
    })),
    ...many(o.quick_purchases, (n): Unit => ({
      do: "quick",
      n,
      until: n < quickCounted ? "counted" : n < carried ? "moving" : "bought",
    })),
    ...many(Math.min(o.disputes, counted), (n): Unit => ({ do: "dispute", n })),
    ...many(o.suppliers > 2 ? 3 : 1, (n): Unit => ({ do: "proposal", n })),
  );
  if (o.publication !== "drafts" && o.images && o.customers) {
    const cancelled = o.orders >= 10 ? 2 : 0;
    units.push(
      ...many(o.orders, (n): Unit => {
        const share = n / o.orders,
          end: End =
            n < o.returns
              ? "returned"
              : n < o.returns + cancelled
                ? "cancelled"
                : share < 0.7
                  ? "delivered"
                  : share < 0.8
                    ? "shipped"
                    : share < 0.87
                      ? "packed"
                      : share < 0.93
                        ? "picking"
                        : "paid";
        return { do: "sale", n, end, ago: Math.floor((1 - share) * (o.days - 1) * (share < 0.7 ? 1 : 0.35)) };
      }),
      ...many(o.failed ? 2 : 0, (n): Unit => ({ do: "declined", n })),
    );
  }
  return units;
}
/** What will be made, before anything is made. */
export function preview(o: DemoOptions) {
  const units = plan(o),
    list = chosen(o),
    n = (what: Unit["do"], when: (u: never) => boolean = () => true) =>
      units.filter((u) => u.do === what && when(u as never)).length,
    skus = list.reduce((t, p) => t + Math.min(o.max_variants, p.colors.length * (p.sizes.length || 1)), 0),
    states = (s: SampleProduct["state"]) => list.filter((p) => p.state === s).length,
    noSales = !n("sale") && o.orders > 0;
  return {
    counts: [
      { label: "Suppliers", count: o.suppliers },
      { label: "Warehouses", count: o.warehouse_id ? 0 : 2 },
      { label: "Products", count: list.length },
      { label: "Sizes and colors to sell (SKUs)", count: skus },
      { label: "Categories used", count: new Set(list.map((p) => p.category)).size },
      { label: "Purchase orders", count: n("purchase") },
      { label: "Quick purchases", count: n("quick") },
      { label: "Supplier bills", count: n("purchase", (u: Unit & { bill: boolean }) => u.bill) + n("quick") },
      {
        label: "Inbound shipments",
        count:
          n("purchase", (u: { until: Stage }) => ["moving", "arrived", "counted"].includes(u.until)) +
          n("quick", (u: { until: string }) => u.until !== "bought"),
      },
      {
        label: "Goods counted in",
        count:
          n("purchase", (u: { until: Stage }) => u.until === "counted") +
          n("quick", (u: { until: string }) => u.until === "counted"),
      },
      { label: "Supplier disputes", count: n("dispute") },
      { label: "Supplier proposals", count: n("proposal") },
      { label: "Customers", count: Math.min(o.customers, n("sale")) },
      { label: "Customer orders", count: n("sale") },
      { label: "Customer returns", count: n("sale", (u: { end: End }) => u.end === "returned") },
      { label: "Declined payments", count: n("declined") },
    ].filter((c) => c.count),
    products: list.slice(0, 12).map((p) => ({ name: p.name, price_minor: p.price, stock: p.stock })),
    notes: [
      ...(list.length < o.products ? [`Only ${list.length} products fit the categories and prices you chose.`] : []),
      ...(noSales
        ? ["No customer orders: they need published products, and publishing needs pictures and at least one customer."]
        : []),
      ...(states("live") < list.length && o.publication === "mixed"
        ? [
            `${list.length - states("live")} products are left unfinished, waiting, switched off or coming soon, so you can see each situation.`,
          ]
        : []),
    ],
    units: units.length,
  };
}

/** Refuses anywhere but in a practice database that is connected to nothing real. */
export async function allowed(): Promise<void> {
  const b = await ask((tx) => business(tx));
  if (!b.is_demo) throw conflict("Sample data is only for a practice database. This one holds your real records.");
  const real = [connected.shopify() && "Shopify", connected.books() && "Druthion Books"].filter(Boolean);
  if (real.length)
    throw conflict(`${real.join(" and ")} is connected here, and sample data could reach it. Nothing was added.`);
}

type State = {
  warehouse?: string;
  bin?: string;
  suppliers?: string[];
  products?: Record<string, string>;
  bad?: string[];
};
const near = (list: string[], n: number) => list[n % list.length]!;
async function work(u: Unit, o: DemoOptions, batch: string, s: State, c: acts.Crew): Promise<void> {
  const key = batch.slice(0, 4),
    supplier = (n: number) => near(s.suppliers!, n);
  switch (u.do) {
    case "place": {
      Object.assign(s, await acts.stage(c, key, o.warehouse_id, o.days));
      return;
    }
    case "supplier":
      (s.suppliers ??= []).push((await acts.addSupplier(c, SUPPLIERS[u.n]!, key)).id);
      return;
    case "product": {
      const p = chosen(o)[u.n]!;
      (s.products ??= {})[p.code] = (
        await acts.makeProduct(c, p, u.n, {
          bin: s.bin!,
          supplier: supplier(makerOf(p.category)),
          images: o.images,
          publish: true,
          maxVariants: o.max_variants,
        })
      ).id;
      return;
    }
    case "purchase": {
      const wanted = await goods(o, s, u.n);
      const po = await acts.order(c, wanted.supplier, s.warehouse!, wanted.lines);
      if (u.until === "draft") return;
      if (u.until === "approved") {
        await purchasing.staffMove(c.owner, po.id, "approved", "");
        return;
      }
      await acts.approve(c, po.id);
      if (u.until === "sent") return;
      await acts.accept(po.id, wanted.supplier, u.until === "accepted" ? "accepted" : "in_procurement");
      if (u.until === "accepted") return;
      const day = (n: number) => daysAgo(Math.max(1, Math.round((o.days * n) / 100)));
      const bill = async () => (u.bill ? acts.billFor(c, po.id, day(15)) : null);
      if (u.until === "making") {
        await bill();
        return;
      }
      if (u.paid !== "none")
        await acts.pay(
          c,
          { purchase_order_id: po.id },
          Math.round(po.total_minor * 0.3),
          day(30),
          `sample-adv-${po.id}`,
        );
      await purchasing.supplierMove(acts.contactOf(wanted.supplier), po.id, "ready_to_ship", "");
      const box = await acts.send(c, po.id, wanted.supplier);
      const b = await bill();
      if (u.until === "moving") return;
      await acts.arrive(c, box.id);
      if (u.until === "arrived") return;
      await acts.freight(c, box.id, 40 + u.n * 7);
      await acts.count(c, box.id, s.bin!, (n, i) =>
        u.bad && i === 0
          ? { accepted: n - 3, damaged: 2, missing: 1, note: "Sample: broken in transit" }
          : { accepted: n },
      );
      await acts.landed(c, box.id);
      if (u.bad) (s.bad ??= []).push(po.id);
      else if (b) {
        await bills.approve(c.owner, b.id);
        const now = await acts.need(acts.row("supplier_bills", { id: b.id }), "The bill"),
          owed = now.total_minor - now.paid_minor - now.credited_minor;
        if (u.paid === "all" && owed > 0) await acts.pay(c, { bill_id: b.id }, owed, day(5), `sample-pay-${b.id}`);
      }
      return;
    }
    case "quick": {
      const g = await goods(o, s, u.n + 3),
        lines = g.lines.map((l) => ({
          variant_id: l.variant_id,
          name: "",
          category_id: null,
          quantity: l.quantity,
          unit_cost_minor: l.rupees * 100,
        })),
        total = lines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, 0),
        day = daysAgo(Math.max(1, o.days - u.n * Math.floor(o.days / 6) - 1));
      const made = await quick.create(
        c.owner,
        pv.quickPurchase.parse({
          supplier_id: g.supplier,
          shop: null,
          warehouse_id: s.warehouse,
          invoice_number: `SHOP-${key}-${u.n + 1}`,
          invoice_date: day,
          lines,
          total_minor: total,
          payment: { amount_minor: total, method: "Cash", reference: "SAMPLE, no money moved", paid_on: day },
          carried_by: u.until === "bought" ? "" : "Sample traveler",
          notes: "Sample purchase in the shop",
        }),
      );
      if (!made.shipment_id) return;
      await acts.depart(c, made.shipment_id);
      if (u.until !== "counted") return;
      await shipments.reviewCompliance(c.owner, made.shipment_id, { status: "cleared", notes: "Sample check" });
      await shipments.move(c.helper, made.shipment_id, "delivered", "");
      await acts.count(c, made.shipment_id, s.bin!);
      await acts.freight(c, made.shipment_id, 60, "other");
      await acts.landed(c, made.shipment_id);
      await bills.approve(c.helper, made.bill_id);
      return;
    }
    case "dispute": {
      const lines = await acts.rows("po_lines", { purchase_order_id: s.bad![u.n]! }),
        counted = (await acts.rows("receipt_lines", { po_line_id: lines.map((l) => l.id) })).find((r) => r.damaged)!,
        d = await disputes.open(
          c.helper,
          pv.dispute.parse({
            po_line_id: counted.po_line_id,
            receipt_line_id: counted.id,
            reason: "damaged",
            quantity: 2,
            amount_minor: null,
            note: "Sample: arrived broken",
          }),
        );
      if (u.n % 3 === 1)
        await disputes.answer(c.helper, d.id, {
          outcome: "refused",
          amount_minor: null,
          note: "Sample: says it was packed well",
        });
      if (u.n % 3 === 2 && (await acts.row("supplier_bills", { purchase_order_id: s.bad![u.n]! })))
        await disputes.answer(c.helper, d.id, { outcome: "credit", amount_minor: null, note: "Sample: agreed" });
      return;
    }
    case "proposal": {
      const who = acts.contactOf(supplier(u.n)),
        [name, category, rupees] = [
          ["Sample etikoppaka toy set", "Home Décor", 420],
          ["Sample silk pouch", "Accessories", 160],
          ["Sample lac bangles", "Jewellery", 210],
        ][u.n] as [string, string, number];
      const p = await proposals.save(
        who,
        null,
        proposal.parse({
          name,
          category,
          description: "An idea from a sample supplier.",
          unit_cost_minor: rupees * 100,
          moq: 10,
          weight_g: 200,
          lead_time_days: 14,
        }),
      );
      if (u.n < 2) await proposals.move(who, p.id, "submitted");
      return;
    }
    case "sale": {
      const list = await ask((tx) => repo.sellable(tx, batch, 4));
      if (!list.length) return;
      const lines = Array.from({ length: 1 + (u.n % 3) }, (_, i) => list[(u.n * 7 + i * 11) % list.length]!).filter(
          (v, i, a) => a.findIndex((x) => x.id === v.id) === i,
        ),
        who = u.n % o.customers,
        at = new Date(Date.now() - u.ago * 86_400_000 - ((u.n * 37) % 600) * 60_000);
      const sold = await acts.sell(
        acts.buyer(who, PEOPLE[who % PEOPLE.length]!, PLACES[who % PLACES.length]!, key),
        lines.map((v, i) => ({
          sku: v.sku,
          title: v.title,
          quantity: i === 0 && u.n % 5 === 0 ? 2 : 1,
          unitPrice: v.price,
        })),
        at,
      );
      if (u.end === "cancelled") {
        await orders.requestCancel(c.owner, sold.id, "Sample: ordered twice by mistake");
        return;
      }
      await acts.fulfil(c, sold.id, u.end === "returned" ? "delivered" : u.end);
      if (u.end === "returned")
        await acts.takeBack(c, sold.id, s.bin!, {
          reason: [
            "Sample: color is different",
            "Sample: too small",
            "Sample: changed mind",
            "Sample: arrived broken",
            "Sample: gift not needed",
          ][u.n % 5]!,
          until: (["refunded", "requested", "refunded", "inspected", "approved"] as const)[u.n % 5]!,
          damaged: u.n % 5 === 3,
        });
      return;
    }
    case "declined": {
      const list = await ask((tx) => repo.sellable(tx, batch, 2)),
        v = list[(u.n * 13 + 5) % (list.length || 1)];
      if (!v) return;
      const [name, place] = [PEOPLE[u.n + 20]!, PLACES[u.n]!],
        opened = await checkout.start(
          { key: crypto.randomUUID(), lines: [{ variant_id: v.id, quantity: 1, price_minor: v.price }] } as never,
          "sample",
        );
      await checkout.practicePay(
        opened.id,
        {
          email: `sample.${name.toLowerCase()}@example.com`,
          address: {
            name: `Sample ${name}`,
            line1: "1 Sample St",
            city: place[0],
            state: place[1],
            postal_code: place[2],
            country: "US",
          },
          result: "declined",
        } as never,
        "sample",
      );
    }
  }
}
/** What the n-th order buys: things that run low first, from the supplier who makes them. */
async function goods(o: DemoOptions, s: State, n: number) {
  const list = chosen(o),
    makers = [...new Set(list.map((p) => makerOf(p.category) % s.suppliers!.length))],
    maker = makers[n % makers.length]!,
    mine = list
      .filter((p) => makerOf(p.category) % s.suppliers!.length === maker && p.state !== "incomplete")
      .sort((a, b) => a.stock - b.stock),
    round = Math.floor(n / makers.length),
    picked = (mine.length ? mine : list).filter((_, i, a) => i >= (round * 2) % a.length).slice(0, 2),
    lines: acts.Wanted = [];
  for (const p of picked) {
    const [v] = await acts.rows("variants", { product_id: s.products![p.code]!, active: true }, "sku");
    if (v) lines.push({ variant_id: v.id, quantity: 10 + ((n * 5) % 20), rupees: p.rupees });
  }
  return { supplier: s.suppliers![maker]!, lines };
}

/** Works for a few seconds, remembers how far it came, and says so. The page asks again until it is done. */
export async function carryOn(actor: Actor, batch: repo.Batch, seconds: number) {
  const o = batch.options as DemoOptions,
    units = plan(o),
    state = batch.state as State,
    c = acts.crew(actor),
    end = Date.now() + seconds * 1000;
  let done = batch.done;
  try {
    while (done < units.length && Date.now() < end) {
      await inBatch(batch.id, () => work(units[done]!, o, batch.id, state, c));
      done++;
      await write(c.owner, (tx) => repo.progress(tx, batch.id, done, state));
    }
  } catch (e) {
    console.error(JSON.stringify({ job: "sample data", unit: units[done], error: (e as Error).message }));
    await write(c.owner, (tx) =>
      repo.finish(tx, batch.id, "failed", `${WHAT[units[done]!.do]}: ${(e as Error).message}`),
    );
    return;
  }
  await write(c.owner, (tx) =>
    done === units.length ? repo.finish(tx, batch.id, "ready") : repo.release(tx, batch.id),
  );
}
export const WHAT: Record<Unit["do"], string> = {
  place: "Warehouses",
  supplier: "Suppliers",
  product: "Products",
  purchase: "Purchase orders",
  quick: "Quick purchases",
  dispute: "Disputes",
  proposal: "Proposals",
  sale: "Customer orders",
  declined: "Declined payments",
};
