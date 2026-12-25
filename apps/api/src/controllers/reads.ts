import { z } from "zod";
import type { ReadPath } from "@alankara/shared/dto/answers";
import { answers } from "@alankara/shared/dto/answers";
import { route, type Access, type Context } from "@/middleware/router";
import { PRODUCT_SORTS } from "@/repositories/views";
import * as drafts from "@/services/drafts";
import * as reads from "@/services/reads";
import { daysAgo, today } from "@alankara/shared/utilities/dates";
import { invalid } from "@/utilities/errors";

const get = (path: ReadPath, access: Access, summary: string, handler: (c: Context) => Promise<unknown>) =>
  route("GET", path, access, summary, null, handler, { response: answers[path] });
/** The days a list is asked for: today, or from and to. */
const days = (c: Context): [string, string] | null => {
  if (c.query.get("day") === "today") return [today(), today()];
  const at = [c.query.get("from") ?? "", c.query.get("to") ?? ""],
    ok = at.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)));
  return ok ? (at as [string, string]) : null;
};
/** Lists take page, search, status, and needs for one kind of waiting work. Several statuses are separated by commas. */
const page = ({ query }: Context) => ({
  page: Math.min(10_000, Math.max(1, Number.parseInt(query.get("page") ?? "") || 1)),
  search: query.get("search") ?? "",
  status: query.get("status")?.split(",").filter(Boolean),
  needs: query.get("needs"),
});
const date = z.iso.date(),
  uuid = z.uuid();
const filters = ({ query }: Context) => {
  const take = (k: string, kind: z.ZodType<string>) => {
    const v = query.get(k);
    if (!v) return null;
    if (!kind.safeParse(v).success) throw invalid(`Check ${k}.`);
    return v;
  };
  return {
    from: take("from", date) ?? daysAgo(29),
    to: take("to", date) ?? today(),
    category: query.get("category") || null,
    product: take("product", uuid),
    supplier: take("supplier", uuid),
    warehouse: take("warehouse", uuid),
  };
};
const id = (c: Context) => c.params.id!;
const list = [
  get("/me", "signed_in", "Who is signed in, with roles.", async (c) => c.actor),
  get("/options", "staff", "Everything a form can choose from.", (c) => reads.options(c.actor)),
  get("/settings", "staff", "Business profile, rules, rates, people and connections.", (c) => reads.settings(c.actor)),
  get(
    "/dashboard",
    "staff",
    "The home page figures. Filter with from, to, category, product, supplier and warehouse.",
    (c) => reads.dashboard(c.actor, filters(c)),
  ),
  get("/next-steps", "staff", "The work that waits for you, most urgent first, with the list of each.", (c) =>
    reads.nextSteps(c.actor),
  ),
  get("/reports", "staff", "Profit by product, stock age and supplier results. Same filters as the dashboard.", (c) =>
    reads.report(c.actor, filters(c)),
  ),
  get("/suppliers", "staff", "List suppliers.", (c) => reads.suppliers(c.actor, page(c))),
  get("/suppliers/:id", "staff", "One supplier with orders, prices and balance.", (c) =>
    reads.supplier(c.actor, id(c)),
  ),
  get("/proposals", "staff", "List product proposals.", (c) => reads.proposals(c.actor, page(c))),
  get("/proposals/:id", "staff", "One proposal with messages and similar offers.", (c) =>
    reads.proposal(c.actor, id(c)),
  ),
  get("/sourcing-requests", "staff", "List requests for quotes.", (c) => reads.requests(c.actor, page(c))),
  get("/sourcing-requests/:id", "staff", "One request with its quotes.", (c) => reads.request(c.actor, id(c))),
  get("/requisitions", "staff", "The latest 100 requisitions. Filter with status.", (c) =>
    reads.requisitions(c.actor, c.query.get("status") ?? undefined),
  ),
  get("/supplier-prices", "staff", "What each supplier charges for each product.", (c) =>
    reads.supplierPrices(c.actor),
  ),
  get("/purchase-orders", "staff", "List purchase orders.", (c) => reads.purchaseOrders(c.actor, page(c))),
  get("/purchase-orders/:id", "staff", "One purchase order with lines, bills, payments and shipments.", (c) =>
    reads.purchaseOrder(c.actor, id(c)),
  ),
  get("/supplier-disputes", "staff", "List disputes with suppliers.", (c) => reads.disputes(c.actor, page(c))),
  get("/drafts", "staff", "Your own unfinished step forms.", (c) => drafts.list(c.actor)),
  get("/drafts/:id", "staff", "One of your unfinished step forms.", (c) => drafts.get(c.actor, id(c))),
  get("/shipments", "staff", "List inbound shipments.", (c) => reads.shipments(c.actor, page(c))),
  get("/shipments/:id", "staff", "One shipment with receipts, costs and landed cost.", (c) =>
    reads.shipment(c.actor, id(c)),
  ),
  get("/shippable-lines", "staff", "Order lines that are ready to ship.", (c) => reads.shippable(c.actor)),
  get("/supplier-bills", "staff", "List supplier bills.", (c) => reads.bills(c.actor, page(c))),
  get("/supplier-bills/:id", "staff", "One bill with its match, credits and payments.", (c) =>
    reads.bill(c.actor, id(c)),
  ),
  get("/supplier-payments", "staff", "List payments made to suppliers.", (c) => reads.payments(c.actor, page(c))),
  get("/supplier-returns", "staff", "The latest 200 returns to suppliers.", (c) => reads.supplierReturns(c.actor)),
  get(
    "/products",
    "staff",
    "List products with stock and price. Filter with category, website, stock and supplier, order with sort.",
    (c) => {
      const q = c.query,
        sort = q.get("sort") ?? "newest";
      for (const k of ["category", "supplier"])
        if (q.get(k) && !uuid.safeParse(q.get(k)).success) throw invalid(`Check ${k}.`);
      return reads.products(c.actor, {
        ...page(c),
        category: q.get("category") || null,
        supplier: q.get("supplier") || null,
        website: q.get("website") || null,
        stock: q.get("stock") || null,
        sort: sort in PRODUCT_SORTS ? (sort as keyof typeof PRODUCT_SORTS) : "newest",
      });
    },
  ),
  get("/products/:id", "staff", "One product with variants, stock, lots and prices.", (c) =>
    reads.product(c.actor, id(c)),
  ),
  get("/pricing", "staff", "Prices, costs and contribution of every variant.", (c) => reads.pricing(c.actor)),
  get(
    "/inventory/stock",
    "staff",
    "Stock by variant and warehouse. low=1 for products to reorder; level=ok, low or out for one group.",
    (c) =>
      reads.stock(c.actor, {
        ...page(c),
        low: c.query.get("low") === "1",
        level: (["ok", "low", "out"] as const).find((x) => x === c.query.get("level")),
      }),
  ),
  get("/inventory/movements", "staff", "Every change of stock, newest first.", (c) =>
    reads.movements(c.actor, page(c)),
  ),
  get("/orders", "staff", "List customer orders. problem=1 or day=today narrow the list; from and to are days.", (c) =>
    reads.orders(c.actor, {
      ...page(c),
      exception: c.query.get("problem") === "1",
      days: days(c),
      live: c.query.get("day") === "today",
    }),
  ),
  get("/customers", "staff", "List customers.", (c) => reads.customers(c.actor, page(c))),
  get("/returns", "staff", "The latest 200 customer returns.", (c) => reads.returns(c.actor)),
  get("/refunds", "staff", "The latest 200 refunds.", (c) => reads.refunds(c.actor)),
  get("/integrations/shopify", "staff", "The Shopify connection, its queue and messages.", (c) =>
    reads.shopifyState(c.actor, page(c)),
  ),
  get("/integrations/books", "staff", "The Books connection, its events and payouts.", (c) =>
    reads.booksState(c.actor, page(c)),
  ),
  get("/audit-events", "staff", "Who changed what. Administrators and auditors only.", (c) =>
    reads.auditTrail(c.actor, page(c)),
  ),
  get("/supplier/home", "supplier", "What waits for you.", (c) => reads.supplierHome(c.actor)),
  get("/supplier/profile", "supplier", "Your own profile and documents.", (c) => reads.supplierProfile(c.actor)),
  get("/supplier/products", "supplier", "Your products.", (c) => reads.proposals(c.actor, page(c))),
  get("/supplier/products/:id", "supplier", "One of your products.", (c) => reads.supplierProduct(c.actor, id(c))),
  get("/supplier/requests", "supplier", "Requests you may quote on.", (c) => reads.requests(c.actor, page(c))),
  get("/supplier/requests/:id", "supplier", "One request with your quote.", (c) =>
    reads.supplierRequest(c.actor, id(c)),
  ),
  get("/supplier/purchase-orders", "supplier", "Your purchase orders.", (c) => reads.purchaseOrders(c.actor, page(c))),
  get("/supplier/purchase-orders/:id", "supplier", "One of your purchase orders.", (c) =>
    reads.supplierOrder(c.actor, id(c)),
  ),
  get("/supplier/shipments", "supplier", "Your shipments.", (c) => reads.shipments(c.actor, page(c))),
  get("/supplier/shipments/:id", "supplier", "One of your shipments.", (c) => reads.supplierShipment(c.actor, id(c))),
  get("/supplier/bills", "supplier", "Your invoices.", (c) => reads.bills(c.actor, page(c))),
  get("/supplier/bills/:id", "supplier", "One of your invoices.", (c) => reads.supplierBill(c.actor, id(c))),
  get("/supplier/payments", "supplier", "Payments you received.", (c) => reads.payments(c.actor, page(c))),
];
/** Kept apart, because /orders/export and /orders/picking-list must be tried first. */
export const orderById = get("/orders/:id", "staff", "One order with parcels, returns, refunds and profit.", (c) =>
  reads.order(c.actor, id(c)),
);
export default list;
