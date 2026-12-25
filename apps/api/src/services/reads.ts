import { connected, env } from "@/config/env";
import * as base from "@/repositories/base";
import { read, type Tx } from "@/repositories/db";
import * as reports from "@/repositories/reports";
import * as purchasing from "@/repositories/purchasing";
import * as views from "@/repositories/views";
import type { Actor } from "@alankara/shared/types/actor";
import { notFound } from "@/utilities/errors";
import { photoLinks } from "./admin";
import { business, requireSupplier } from "./common";
import { analyse } from "./pricing-math";
import { scheduleOf } from "./payment-schedule";
import { check } from "./shopify";
import * as guide from "./guide";
import { LISTS, WORK } from "@alankara/shared/utilities/work";
import type { NextStep } from "@alankara/shared/dto/guide";

/** Every read of the API. The database decides which rows a person sees; the answer's shape decides which fields. */
type Page = views.Page;
const reader = (actor: Actor, ...roles: string[]) =>
  actor.roles.some((r) => ["admin", "auditor", ...roles].includes(r));
const found = <T>(row: T | null | undefined, what: string): T => {
  if (!row) throw notFound(what);
  return row;
};
const documents = (tx: Tx, type: string, id: string, order = "created_at") =>
  base.list(tx, "documents", { owner_type: type, owner_id: id, uploaded: true }, order);
/** Adds what to do next, worked out from the same answer. */
const guided = <T, G>(row: T, next: (row: T) => G): T & { guide: G } => ({ ...row, guide: next(row) });
const history = (tx: Tx, type: string, id: string) =>
  base.list(tx, "status_history", { entity_type: type, entity_id: id }, "id", true);
async function linked<T extends { documents: base.Row<"documents">[] }>(row: T) {
  const urls = await photoLinks(row.documents.filter((d) => d.kind === "photo").map((d) => d.path));
  return { ...row, documents: row.documents.map((d) => ({ ...d, url: urls[d.path] ?? null })) };
}
async function withPhotos<T extends { photo: string | null }>(page: { rows: T[]; more: boolean }) {
  const urls = await photoLinks(page.rows.flatMap((r) => r.photo ?? []));
  return { ...page, rows: page.rows.map((r) => ({ ...r, photo: (r.photo && urls[r.photo]) || null })) };
}

export const options = (actor: Actor) =>
  read(actor, async (tx) => {
    const [suppliers, products, variants, currencies, warehouses, bins, categories] = await Promise.all([
      base.list(tx, "suppliers", {}, "name"),
      base.list(tx, "products", {}, "name"),
      views.variantOptions(tx),
      base.list(tx, "currencies", { active: true }, "code"),
      base.list(tx, "warehouses", { active: true }, "name"),
      views.binOptions(tx),
      views.categories(tx),
    ]);
    return { suppliers, products, variants, currencies, warehouses, bins, categories };
  });
export const settings = (actor: Actor) =>
  read(actor, async (tx) => ({
    business: await business(tx),
    rates: await base.list(tx, "exchange_rates", {}, "rate_date", true, 10),
    warehouses: await base.list(tx, "warehouses", {}, "name"),
    people: await views.people(tx),
    connected: Object.fromEntries(Object.entries(connected).map(([k, on]) => [k, on()])),
  }));

type Filters = Omit<reports.Filters, "timezone">;
const zoned = (f: Filters): reports.Filters => ({ ...f, timezone: env().BUSINESS_TIMEZONE });
export const dashboard = (actor: Actor, f: Filters) =>
  read(actor, async (tx) => {
    const sales = reader(actor, "sales", "finance");
    const [figures, best, slow] = await Promise.all([
      reports.dashboard(tx, zoned(f)),
      sales ? reports.byProduct(tx, zoned(f), 5) : [],
      reports.slowMovers(tx, zoned(f)),
    ]);
    // A role without the rows would get a wrong zero, so it gets no figure at all.
    const hidden = [
      ...(sales ? [] : ["sales", "gross_profit", "contribution", "refunds", "purchases"]),
      ...(reader(actor, "finance", "procurement") ? [] : ["advances", "bills_owed", "bills_waiting"]),
    ];
    return {
      figures: Object.fromEntries(Object.entries(figures).filter(([k]) => !hidden.includes(k))),
      best,
      slow: slow.slice(0, 5),
    };
  });
export const report = (actor: Actor, f: Filters) =>
  read(actor, async (tx) => ({
    profit: reader(actor, "sales", "finance") ? await reports.byProduct(tx, zoned(f)) : [],
    aging: await reports.aging(tx, zoned(f)),
    suppliers: await reports.supplierPerformance(tx),
    aging_days: (await business(tx)).settings.agingDays,
  }));

export const suppliers = (actor: Actor, p: Page) => read(actor, (tx) => views.suppliers(tx, p));
export const supplier = async (actor: Actor, id: string) =>
  linked(
    await read(actor, async (tx) =>
      guided(
        {
          ...found(await base.find(tx, "suppliers", { id }), "Supplier"),
          orders: (await views.purchaseOrders(tx, { supplier: id })).rows,
          products: await views.supplierPrices(tx, { supplier: id }),
          balance: await views.supplierBalance(tx, id),
          notes: await base.list(tx, "supplier_notes", { supplier_id: id }, "created_at", true),
          documents: await documents(tx, "supplier", id),
          bills: (await views.bills(tx, { supplier: id })).rows,
          payments: (await views.payments(tx, { supplier: id })).rows,
          disputes: (await views.disputes(tx, { supplier: id })).rows,
          free_credits: await purchasing.freeCredits(tx, { supplier: id }),
          portal: Boolean(await base.find(tx, "supplier_users", { supplier_id: id })),
          history: await history(tx, "supplier", id),
        },
        (s) => guide.supplier(actor, s),
      ),
    ),
  );

export const proposals = async (actor: Actor, p: Page) => withPhotos(await read(actor, (tx) => views.proposals(tx, p)));
const proposalFile = async (tx: Tx, id: string) => {
  const p = found(await base.find(tx, "proposals", { id }), "Proposal");
  return {
    ...p,
    documents: await base.list(tx, "documents", { owner_id: [id, p.product_id ?? id], uploaded: true }, "created_at"),
    messages: await base.list(tx, "proposal_messages", { proposal_id: id }, "created_at"),
  };
};
export const proposal = async (actor: Actor, id: string) =>
  linked(
    await read(actor, async (tx) => {
      const p = await proposalFile(tx, id);
      if (p.status === "draft") throw notFound("Proposal");
      return {
        ...p,
        guide: guide.proposal(actor, p),
        supplier: await base.find(tx, "suppliers", { id: p.supplier_id }),
        similar: await views.comparable(tx, id),
        history: await history(tx, "proposal", id),
      };
    }),
  );

export const requests = (actor: Actor, p: Page) => read(actor, (tx) => views.requests(tx, p));
export const request = (actor: Actor, id: string) =>
  read(actor, async (tx) =>
    guided(
      {
        ...found(await base.find(tx, "sourcing_requests", { id }), "Request"),
        quotes: await views.quotes(tx, id),
      },
      (r) => guide.request(actor, r),
    ),
  );
export const requisitions = (actor: Actor, status?: string) => read(actor, (tx) => views.requisitions(tx, status));
export const supplierPrices = (actor: Actor) => read(actor, (tx) => views.supplierPrices(tx, {}));

/** Orders with a part of the payment due and no approved bill that already asks for the money. */
const dueOrders = async (tx: Tx) => {
  const due: string[] = [];
  for (const po of await purchasing.withTerms(tx))
    if ((await scheduleOf(tx, po)).some((t) => t.state === "due" && t.left_minor > 0)) due.push(po.id);
  return due;
};
export const purchaseOrders = (actor: Actor, p: Page) =>
  read(actor, async (tx) =>
    views.purchaseOrders(tx, p.needs === "due" ? { ...p, needs: null, ids: await dueOrders(tx) } : p),
  );
/** The work that waits, counted with the conditions of the lists it opens. Only what this person can do. */
export const nextSteps = (actor: Actor): Promise<NextStep[]> =>
  read(actor, async (tx) => {
    const counts = await views.workCounts(tx),
      mine = WORK.filter((w) => reader(actor, ...w.roles));
    if (mine.some((w) => w.needs === "due")) counts["purchase_orders.due"] = (await dueOrders(tx)).length;
    return mine.flatMap((w) => {
      const count = counts[`${w.list}.${w.needs}`] ?? 0;
      return count
        ? {
            key: `${w.list}.${w.needs}`,
            list: w.list,
            needs: w.needs,
            count,
            label: count === 1 ? w.one : w.many,
            action: w.action,
            href: `${LISTS[w.list]}?needs=${w.needs}`,
          }
        : [];
    });
  });
const orderFile = async (tx: Tx, id: string) => ({
  ...found(await base.find(tx, "purchase_orders", { id }), "Purchase order"),
  lines: await base.list(tx, "po_lines", { purchase_order_id: id }, "description"),
  milestones: await base.list(tx, "po_milestones", { purchase_order_id: id }, "created_at"),
  bills: (await views.bills(tx, { order: id })).rows,
  payments: (await views.payments(tx, { order: id })).rows,
});
export const purchaseOrder = (actor: Actor, id: string) =>
  read(actor, async (tx) => {
    const p = await orderFile(tx, id);
    return guided(
      {
        ...p,
        supplier: await base.find(tx, "suppliers", { id: p.supplier_id }),
        schedule: await scheduleOf(tx, p),
        disputes: (await views.disputes(tx, { order: id })).rows,
        documents: (await documents(tx, "purchase_order", id)).map((d) => ({ ...d, url: null })),
        portal: Boolean(await base.find(tx, "supplier_users", { supplier_id: p.supplier_id })),
        shipments: await views.shipmentsOfOrder(tx, id),
        history: await history(tx, "purchase_order", id),
      },
      (x) => guide.purchaseOrder(actor, x),
    );
  });

export const disputes = (actor: Actor, p: Page) => read(actor, (tx) => views.disputes(tx, p));
export const shippable = (actor: Actor) => read(actor, (tx) => views.shippable(tx));
export const shipments = (actor: Actor, p: Page) => read(actor, (tx) => views.shipments(tx, p));
const shipmentFile = async (tx: Tx, id: string) => ({
  ...found(await base.find(tx, "shipments", { id }), "Shipment"),
  lines: await views.shipmentLines(tx, id),
  documents: await documents(tx, "shipment", id),
  costs: await base.list(tx, "shipment_costs", { shipment_id: id, voided: false }, "created_at"),
});
export const shipment = async (actor: Actor, id: string) =>
  linked(
    await read(actor, async (tx) => {
      const h = await shipmentFile(tx, id);
      const run = (await base.list(tx, "landed_cost_runs", { shipment_id: id }, "created_at", true)).find(
        (r) => r.status !== "superseded",
      );
      return guided(
        {
          ...h,
          run: run ?? null,
          run_lines: run ? await views.landedLines(tx, run.id) : [],
          supplier: await base.find(tx, "suppliers", { id: h.supplier_id }),
          compliance: await base.find(tx, "shipment_compliance", { shipment_id: id }),
          receipts: await views.receiptLines(tx, { shipment: id }),
          packages: await base.list(tx, "shipment_packages", { shipment_id: id }, "number"),
          disputes: (await views.disputes(tx, { shipment: id })).rows,
          terms: await purchasing.termsInShipment(tx, id),
          bins: await views.binOptions(tx, h.warehouse_id),
          history: await history(tx, "shipment", id),
        },
        (x) => guide.shipment(actor, x),
      );
    }),
  );

export const bills = (actor: Actor, p: Page & { supplier?: string }) => read(actor, (tx) => views.bills(tx, p));
const billFile = async (tx: Tx, id: string) => ({
  ...found(await base.find(tx, "supplier_bills", { id }), "Bill"),
  lines: await views.billLines(tx, id),
  issues: (await base.list(tx, "match_exceptions", { bill_id: id }, "created_at")).filter(
    (e) => e.status !== "superseded",
  ),
  credits: await base.list(tx, "supplier_credits", { bill_id: id }, "created_at"),
  documents: await documents(tx, "supplier_bill", id),
});
export const bill = async (actor: Actor, id: string) =>
  linked(
    await read(actor, async (tx) => {
      const b = await billFile(tx, id);
      return {
        ...b,
        guide: guide.bill(actor, b),
        supplier: await base.find(tx, "suppliers", { id: b.supplier_id }),
        order: await base.find(tx, "purchase_orders", { id: b.purchase_order_id }),
        payments: (await views.payments(tx, { bill: id })).rows,
        history: await history(tx, "supplier_bill", id),
      };
    }),
  );
export const payments = (actor: Actor, p: Page) => read(actor, (tx) => views.payments(tx, p));
export const supplierReturns = (actor: Actor) => read(actor, (tx) => views.supplierReturns(tx));

export const products = async (actor: Actor, p: views.ProductPage) =>
  withPhotos(await read(actor, (tx) => views.products(tx, p)));
export const product = async (actor: Actor, id: string) =>
  linked(
    await read(actor, async (tx) => {
      const p = found(await base.find(tx, "products", { id }), "Product");
      const variants = await base.list(tx, "variants", { product_id: id }, "sku"),
        ids = variants.map((v) => v.id);
      return {
        ...p,
        variants,
        stock: await base.list(tx, "variant_stock", { variant_id: ids }),
        documents: await documents(tx, "product", id, "sort"),
        suppliers: await views.supplierPrices(tx, { product: id }),
        lots: await views.lots(tx, id),
        movements: (await views.movements(tx, { product: id })).rows.slice(0, 15),
        prices: await base.list(tx, "price_history", { variant_id: ids }, "id", true, 20),
        shopify: await base.find(tx, "integration_mappings", { entity: "product", internal_id: id }),
        purchase_orders: await views.productPurchases(tx, id),
        orders: await views.productOrders(tx, id),
        history: await views.recordEvents(tx, "product", id),
      };
    }),
  );
/** Prices with the contribution each one leaves at the usual fees and shipping. */
export const pricing = (actor: Actor) =>
  read(actor, async (tx) => {
    const { settings: s } = await business(tx);
    return {
      settings: s,
      rows: (await views.pricing(tx)).map((r) => {
        const m =
          r.cost && r.price_minor
            ? analyse({
                landedMinor: Number(r.cost),
                priceMinor: r.price_minor,
                feeBp: s.channelFeeBp,
                feeFixedMinor: s.channelFeeFixedMinor,
                shippingMinor: s.domesticShippingMinor,
              })
            : null;
        return {
          ...r,
          contribution_minor: m?.contributionMinor ?? null,
          contribution_margin_bp: m?.contributionMarginBp ?? null,
        };
      }),
    };
  });
export const stock = (actor: Actor, p: Page & { low?: boolean; level?: "ok" | "low" | "out" }) =>
  read(actor, (tx) => views.stock(tx, p));
export const movements = (actor: Actor, p: Page) => read(actor, (tx) => views.movements(tx, p));

export const orders = (
  actor: Actor,
  p: Page & { exception?: boolean; days?: [string, string] | null; live?: boolean },
) => read(actor, (tx) => views.orders(tx, p));
export const order = (actor: Actor, id: string) =>
  read(actor, async (tx) => {
    const o = found(await base.find(tx, "orders", { id }), "Order");
    return guided(
      {
        ...o,
        customer: await base.find(tx, "customers", { id: o.customer_id }),
        lines: await views.orderLines(tx, id),
        parcels: await views.parcels(tx, id),
        returns: await views.returns(tx, id),
        refunds: await views.refunds(tx, id),
        bins: await views.binOptions(tx, o.warehouse_id),
        payments: await base.list(tx, "order_payments", { order_id: id }, "processed_at"),
        profit: reader(actor, "sales", "finance")
          ? await reports.orderProfit(tx, id, {
              from: "2000-01-01",
              to: "2100-01-01",
              category: null,
              product: null,
              supplier: null,
              warehouse: null,
              timezone: "UTC",
            })
          : null,
        history: await history(tx, "order", id),
      },
      (x) => guide.order(actor, x),
    );
  });
export const customers = (actor: Actor, p: Page) => read(actor, (tx) => views.customers(tx, p));
export const returns = (actor: Actor) => read(actor, (tx) => views.returns(tx));
export const refunds = (actor: Actor) => read(actor, (tx) => views.refunds(tx));

export async function shopifyState(actor: Actor, p: Page) {
  const on = connected.shopify();
  return {
    connected: on,
    domain: env().SHOPIFY_SHOP ?? null,
    shop:
      on && actor.roles.some((r) => ["admin", "sales"].includes(r))
        ? await check(actor).catch((e: Error) => ({ error: e.message }))
        : null,
    ...(await read(actor, async (tx) => ({
      products: await views.productSync(tx),
      warehouses: await base.list(tx, "warehouses", { active: true }, "name"),
      links: await base.list(tx, "integration_mappings", { provider: "shopify", entity: "location" }),
      queue: await views.outbox(tx, p),
      inbox: await views.inbox(tx),
      runs: await base.list(tx, "sync_runs", { provider: "shopify" }, "started_at", true, 15),
    }))),
  };
}
export const booksState = (actor: Actor, p: Page) =>
  read(actor, async (tx) => ({
    connected: connected.books(),
    events: await views.events(tx, p),
    counts: await views.eventCounts(tx),
    payouts: await base.list(tx, "payouts", {}, "issued_on", true, 20),
  }));
export const auditTrail = (actor: Actor, p: Page) => read(actor, (tx) => views.auditTrail(tx, p));

// The supplier side. The same rows, seen by the supplier; src/dto/supplier.ts names what they get.
export const supplierHome = (actor: Actor) => {
  const id = requireSupplier(actor);
  return read(actor, async (tx) => {
    const s = found(await base.find(tx, "suppliers", { id }), "Supplier");
    return {
      name: s.name,
      status: s.status,
      orders: (await views.purchaseOrders(tx, { status: ["sent", "accepted", "in_procurement", "ready_to_ship"] }))
        .rows,
      open_requests: (await views.requests(tx, {})).rows.filter((r) => r.status === "open" && !r.quotes).length,
      discussions: (await views.proposals(tx, { status: ["negotiating"] })).rows.length,
      balance: await views.supplierBalance(tx, id),
    };
  });
};
export const supplierProfile = async (actor: Actor) => {
  const id = requireSupplier(actor);
  return linked(
    await read(actor, async (tx) => ({
      ...found(await base.find(tx, "suppliers", { id }), "Supplier"),
      documents: await documents(tx, "supplier", id),
    })),
  );
};
export const supplierProduct = async (actor: Actor, id: string) =>
  linked(await read(actor, (tx) => proposalFile(tx, id)));
export const supplierRequest = (actor: Actor, id: string) =>
  read(actor, async (tx) => ({
    ...found(await base.find(tx, "sourcing_requests", { id }), "Request"),
    quote: await base.find(tx, "quotations", { request_id: id }),
  }));
export const supplierOrder = (actor: Actor, id: string) =>
  read(actor, async (tx) => ({ ...(await orderFile(tx, id)), shippable: await views.shippable(tx) }));
export const supplierShipment = async (actor: Actor, id: string) =>
  linked(await read(actor, (tx) => shipmentFile(tx, id)));
export const supplierBill = async (actor: Actor, id: string) =>
  linked(
    await read(actor, async (tx) => {
      const b = await billFile(tx, id);
      return { ...b, credits: b.credits.filter((c) => c.status === "approved") };
    }),
  );
