import { z } from "zod";
import type { Part } from "@alankara/shared/dto/assistant";
import type { Guide } from "@alankara/shared/dto/guide";
import { PAGES, type PageKey } from "@alankara/shared/utilities/assistant";
import { daysAgo, localDay, today } from "@alankara/shared/utilities/dates";
import * as config from "@/services/config";
import * as costing from "@/services/costing";
import * as drafts from "@/services/drafts";
import * as products from "@/services/products";
import * as reads from "@/services/reads";
import { invalid } from "@/utilities/errors";
import {
  cash,
  cents,
  day,
  every,
  join,
  money,
  nullish,
  PERIODS,
  periodOf,
  pickBill,
  pickCategory,
  pickOrder,
  pickProduct,
  pickPurchaseOrder,
  pickReturn,
  pickShipment,
  pickSupplier,
  reading,
  record,
  statusWord,
  table,
  usd,
  words,
  type Action,
  type Found,
  type Talk,
} from "./kit";

/** Everything that only looks. These run at once, through the same reads as the screens. */
const say = (text: string): Part => ({ kind: "text", text });
const nothing = z.object({});
const search = nullish(z.string().trim().max(200)).describe("Words to look for in names and numbers.");
const steps = (g: Guide): Part[] => [
  ...(g.blockingIssues.length
    ? [
        {
          kind: "table" as const,
          title: "In the way",
          columns: [{ label: "What" }],
          rows: g.blockingIssues.map((x) => ({ href: x.href, cells: [x.message], alert: true })),
          empty: "",
        },
      ]
    : []),
  ...([g.recommendedAction, ...g.secondaryActions].some(Boolean)
    ? [
        {
          kind: "links" as const,
          links: [g.recommendedAction, ...g.secondaryActions]
            .flatMap((a) => a ?? [])
            .slice(0, 5)
            .map(({ label, href }) => ({ label, href })),
        },
      ]
    : []),
];
const next = (g: Guide) => ({
  next: g.recommendedAction?.label ?? null,
  why: g.recommendedAction?.reason ?? g.note,
  in_the_way: g.blockingIssues.map((x) => x.message),
});

const PRODUCT_NEEDS = ["price", "photo", "publish", "changed", "low"] as const;
const looking: Action[] = [
  // Products
  reading({
    name: "search_products",
    module: "Products",
    title: "Find products",
    about:
      "Find products by name, SKU, category or supplier, or list those that miss something: needs=photo (no photo), price (no price), publish (never published), changed (unpublished changes), low (running low). Gives ids for the other actions.",
    input: z.object({
      search,
      needs: nullish(z.enum(PRODUCT_NEEDS)),
      category: nullish(record("Category")),
      supplier: nullish(record("Supplier")),
      website: nullish(z.enum(["draft", "published", "coming_soon", "changed", "unpublished"])),
      stock: nullish(z.enum(["low", "out"])),
    }),
    run: async (t, i) => {
      const category = i.category ? await pickCategory(t, i.category) : null,
        supplier = i.supplier ? await pickSupplier(t, i.supplier) : null,
        p = await reads.products(t.actor, {
          search: i.search,
          needs: i.needs,
          status: ["draft", "active"],
          category: category?.id ?? null,
          supplier: supplier?.id ?? null,
          website: i.website ?? null,
          stock: i.stock ?? null,
        }),
        q = new URLSearchParams(
          Object.entries({
            q: i.search,
            needs: i.needs,
            category: category?.id,
            supplier: supplier?.id,
            website: i.website,
            stock: i.stock,
          }).flatMap(([k, v]) => (v ? [[k, v]] : [])),
        ).toString(),
        title = {
          photo: "Products without a photo",
          price: "Products without a price",
          publish: "Products never published",
          changed: "Products with unpublished changes",
          low: "Products running low",
        };
      return table(i.needs ? title[i.needs] : "Products", p.rows, {
        columns: [
          ["Product", (r) => r.name],
          ["SKU", (r) => r.skus ?? ""],
          ["Price", (r) => usd(r.price_minor) || "No price", true],
          ["Free", (r) => r.available, true],
          ["Website", (r) => words(r.web_status)],
        ],
        id: (r) => r.id,
        photo: (r) => r.photo,
        href: (r) =>
          `/admin/products/${r.id}${i.needs === "photo" ? "/edit?step=photos" : i.needs === "price" ? "/edit?step=price" : ""}`,
        empty: "No product fits.",
        cut: p.more,
        more: { label: "Open the full list", href: `/admin/products${q ? `?${q}` : ""}` },
      });
    },
  }),
  reading({
    name: "get_product",
    module: "Products",
    title: "Show a product and what it still needs",
    about:
      "One product: price, stock, cost, website state and everything that still stops it from being published. Use it before changing a product.",
    input: z.object({ product: record("Product") }),
    run: async (t, i) => {
      const p = await pickProduct(t, i.product),
        f = await products.editor(t.actor, p.id),
        open = f.review.checks.filter((c) => !c.ok && c.severity === "blocker"),
        rows: [string, string][] = [
          ["Category", f.crumbs.map((c) => c.name).join(", ") || "None"],
          ["Price", usd(p.price_minor) || "No price"],
          ["Free to sell", String(p.available)],
          ["Photos", String(f.photos.length)],
          ["Website", words(f.product.web_status) + (f.changed && f.live ? ", with unpublished changes" : "")],
        ];
      return {
        parts: [
          { kind: "facts", title: p.name, rows, href: `/admin/products/${p.id}` },
          ...(open.length
            ? [
                {
                  kind: "table" as const,
                  title: "Before it can be published",
                  columns: [{ label: "Fix" }],
                  rows: open.map((c) => ({ href: `/admin/products/${p.id}/edit?step=${c.step}`, cells: [c.message] })),
                  empty: "",
                },
              ]
            : []),
        ],
        data: {
          id: p.id,
          name: p.name,
          ...Object.fromEntries(rows),
          description: f.product.description.slice(0, 600),
          short_description: f.product.short_description,
          variants: f.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            title: v.title,
            price: usd(v.price_minor),
            free: v.free,
            ...(t.actor.roles.some((r) => ["admin", "sales", "finance", "procurement"].includes(r))
              ? { landed_cost: usd(v.cost_minor) }
              : {}),
          })),
          to_fix_before_publishing: open.map((c) => c.message),
        },
      };
    },
  }),
  reading({
    name: "get_readiness_issues",
    module: "Website",
    title: "Show what stops products from being sold",
    about:
      "Checks products that are not on the website, or have unpublished changes, against every publishing rule. show=ready lists those that can be published now, show=blocked those that cannot.",
    roles: ["sales"],
    input: z.object({ show: nullish(z.enum(["all", "ready", "blocked"])) }),
    run: async (t, i) => {
      const [draft, off, changed] = await Promise.all(
        ["draft", "unpublished", "changed"].map((website) =>
          reads.products(t.actor, { status: ["draft", "active"], website }),
        ),
      );
      const rows = [...new Map([...draft!.rows, ...off!.rows, ...changed!.rows].map((r) => [r.id, r])).values()],
        checked: { r: (typeof rows)[number]; issues: string[]; step: string }[] = [];
      for (const r of rows) {
        const { checks } = (await products.editor(t.actor, r.id)).review,
          open = checks.filter((c) => !c.ok && c.severity === "blocker");
        checked.push({ r, issues: open.map((c) => c.message), step: open[0]?.step ?? "review" });
      }
      const ready = checked.filter((c) => !c.issues.length),
        blocked = checked.filter((c) => c.issues.length),
        shown = i.show === "ready" ? ready : i.show === "blocked" ? blocked : [...blocked, ...ready];
      return table(i.show === "ready" ? "Ready to publish" : "Before publishing", shown, {
        columns: [
          ["Product", (c) => c.r.name],
          ["To fix", (c) => c.issues.join(" ") || "Nothing. It can be published."],
        ],
        id: (c) => c.r.id,
        alert: (c) => c.issues.length > 0,
        href: (c) => `/admin/products/${c.r.id}/edit?step=${c.step}`,
        empty: i.show === "ready" ? "No product is ready yet." : "Every product is published and complete.",
        cut: draft!.more || off!.more || changed!.more,
        more: { label: "Open products", href: "/admin/products?website=draft" },
      });
    },
  }),
  // Stock
  reading({
    name: "get_inventory",
    module: "Inventory",
    title: "Show stock",
    about: "Stock by product and warehouse. level: ok (enough), low, or out.",
    input: z.object({ search, level: nullish(z.enum(["ok", "low", "out"])) }),
    run: async (t, i) => {
      const p = await reads.stock(t.actor, { search: i.search, level: i.level }),
        q = new URLSearchParams(
          Object.entries({ q: i.search, level: i.level }).flatMap(([k, v]) => (v ? [[k, v]] : [])),
        );
      return table(
        { ok: "Stock you can sell", low: "Low stock", out: "Out of stock", all: "Stock" }[i.level ?? "all"],
        p.rows,
        {
          columns: [
            ["Product", (r) => (r.title && r.title !== r.name ? `${r.name}, ${r.title}` : r.name)],
            ["SKU", (r) => r.sku],
            ["On hand", (r) => r.on_hand, true],
            ["Held", (r) => r.reserved, true],
            ["Free", (r) => r.available, true],
            ["Coming", (r) => r.incoming, true],
          ],
          id: (r) => r.variant_id,
          alert: (r) => r.available <= 0,
          href: (r) => `/admin/products/${r.product_id}`,
          empty:
            i.level === "low"
              ? "Nothing is running low."
              : i.level === "out"
                ? "Nothing is out of stock."
                : "No stock fits.",
          cut: p.more,
          more: { label: "Open stock", href: `/admin/inventory${q.size ? `?${q}` : ""}` },
        },
      );
    },
  }),
  reading({
    name: "get_low_stock",
    module: "Inventory",
    title: "Show what to order again",
    about: "Products at or below their reorder level, with how many to order and what is already coming.",
    input: nothing,
    run: async (t) => {
      const p = await reads.stock(t.actor, { low: true }),
        rows = p.rows.map((r) => ({
          ...r,
          order: r.available + r.incoming > r.reorder_level ? 0 : r.reorder_quantity,
        }));
      const found = table("Order again", rows, {
        columns: [
          ["Product", (r) => (r.title && r.title !== r.name ? `${r.name}, ${r.title}` : r.name)],
          ["SKU", (r) => r.sku],
          ["Free", (r) => r.available, true],
          ["Coming", (r) => r.incoming, true],
          ["Order", (r) => r.order || "Enough is coming", true],
        ],
        id: (r) => r.variant_id,
        href: (r) => `/admin/products/${r.product_id}`,
        empty: "Nothing needs ordering.",
        cut: p.more,
        more: { label: "Open low stock", href: "/admin/products?needs=low" },
      });
      if (rows.some((r) => r.order))
        found.parts.push({
          kind: "links",
          links: [{ label: "Create purchase order", href: "/admin/purchase-orders/new" }],
        });
      return found;
    },
  }),
  reading({
    name: "get_slow_stock",
    module: "Inventory",
    title: "Show slow stock",
    about: "Stock that has been on the shelf longest, by batch, with its value and last sale.",
    input: nothing,
    run: async (t) => {
      const r = await reads.report(t.actor, whole()),
        rows = r.aging.filter((a) => a.days >= r.aging_days);
      return table(`On the shelf for ${r.aging_days} days or more`, rows, {
        columns: [
          ["Product", (a) => a.name],
          ["SKU", (a) => a.sku],
          ["On hand", (a) => a.on_hand, true],
          ["Days", (a) => a.days, true],
          ["Value", (a) => usd(a.value), true],
          ["Last sold", (a) => day(a.last_sale) || "Never"],
        ],
        id: (a) => a.product_id,
        href: (a) => `/admin/products/${a.product_id}`,
        empty: `Nothing has been on the shelf for ${r.aging_days} days.`,
        more: { label: "Open reports", href: "/admin/reports" },
      });
    },
  }),
  reading({
    name: "get_stock_value",
    module: "Inventory",
    title: "Show what the stock is worth",
    about: "Units on hand and their value at landed cost, and how many products are low or out.",
    roles: ["procurement", "warehouse", "finance", "sales"],
    input: nothing,
    run: async (t) => {
      const { figures: f } = await reads.dashboard(t.actor, whole());
      return facts(
        "Stock",
        [
          ["Units on hand", String(f.on_hand ?? 0)],
          ["Value at landed cost", usd(f.value ?? 0)],
          ["Products running low", String(f.stock_low ?? 0)],
          ["Products out of stock", String(f.stock_out ?? 0)],
        ],
        "/admin/inventory",
      );
    },
  }),
  // Suppliers and buying
  reading({
    name: "search_suppliers",
    module: "Suppliers",
    title: "Find suppliers",
    about:
      "Find suppliers, with contact, payment terms and number of orders. order=most_used puts the usual ones first.",
    roles: ["procurement", "finance"],
    input: z.object({ search, order: nullish(z.enum(["newest", "most_used"])) }),
    run: async (t, i) => {
      const p = await reads.suppliers(t.actor, { search: i.search }),
        rows =
          i.order === "most_used" ? [...p.rows].sort((a, b) => b.orders - a.orders).filter((s) => s.orders) : p.rows,
        word = await statusWord(t, "supplier");
      return table(i.order === "most_used" ? "Suppliers you buy from most" : "Suppliers", rows, {
        columns: [
          ["Supplier", (s) => s.name],
          ["Contact", (s) => [s.contact_name, s.phone].filter(Boolean).join(", ")],
          ["Terms", (s) => s.payment_terms || `${s.payment_terms_days} days`],
          ["Orders", (s) => s.orders, true],
          ["Status", (s) => word(s.status)],
        ],
        id: (s) => s.id,
        href: (s) => `/admin/suppliers/${s.id}`,
        empty: "No supplier fits.",
        cut: p.more,
        more: { label: "Open suppliers", href: "/admin/suppliers" },
      });
    },
  }),
  reading({
    name: "get_supplier",
    module: "Suppliers",
    title: "Show a supplier, its history and balance",
    about: "One supplier: contact, what you owe it, its latest orders and bills.",
    roles: ["procurement", "finance"],
    input: z.object({ supplier: record("Supplier") }),
    run: async (t, i) => {
      const s = await reads.supplier(t.actor, (await pickSupplier(t, i.supplier)).id),
        word = await statusWord(t, "purchase_order"),
        owed = s.balance.map((b) => cash(b.billed - b.credited - b.paid, b.currency)).join(" and ") || "Nothing";
      return join(
        facts(
          s.name,
          [
            ["Contact", [s.contact_name, s.phone, s.email].filter(Boolean).join(", ") || "Not written down"],
            ["Terms", s.payment_terms || `${s.payment_terms_days} days`],
            ["Currency", s.default_currency],
            ["You owe", owed],
          ],
          `/admin/suppliers/${s.id}`,
          { id: s.id },
        ),
        table("Orders", s.orders, {
          columns: [
            ["Order", (o) => o.number],
            ["Total", (o) => cash(o.total_minor, o.currency), true],
            ["Units", (o) => o.units, true],
            ["Made", (o) => day(o.created_at)],
            ["Status", (o) => word(o.status)],
          ],
          id: (o) => o.id,
          href: (o) => `/admin/purchase-orders/${o.id}`,
          empty: "Nothing was ordered from this supplier yet.",
        }),
      );
    },
  }),
  reading({
    name: "compare_suppliers",
    module: "Suppliers",
    title: "Compare what suppliers charge",
    about: "What each supplier charges for the same product, cheapest first. Leave product empty for all.",
    roles: ["procurement", "finance"],
    input: z.object({ product: nullish(z.string().trim().max(200)) }),
    run: async (t, i) => {
      const all = await reads.supplierPrices(t.actor),
        want = i.product?.toLowerCase(),
        rows = all
          .filter((r) => !want || [r.sku, r.name, r.title, r.variant_id].some((x) => x.toLowerCase().includes(want)))
          .sort((a, b) => a.sku.localeCompare(b.sku) || (a.usd ?? Infinity) - (b.usd ?? Infinity));
      return table("Supplier prices", rows, {
        columns: [
          ["Product", (r) => r.name],
          ["Supplier", (r) => r.supplier_name],
          ["Price", (r) => cash(r.unit_cost_minor, r.currency), true],
          ["In dollars", (r) => usd(r.usd), true],
          ["At least", (r) => r.moq, true],
          ["Days", (r) => r.lead_time_days, true],
        ],
        id: (r) => r.variant_id,
        href: (r) => `/admin/suppliers/${r.supplier_id}`,
        empty: "No supplier price is written down yet. It is kept when you buy or approve a proposal.",
        more: { label: "Open quotes", href: "/admin/sourcing" },
      });
    },
  }),
  reading({
    name: "get_purchase_orders",
    module: "Purchasing",
    title: "Show purchase orders",
    about:
      "Purchase orders. show: open (not finished), draft, late (past the expected ship date), partly_received, to_pay (a payment is due).",
    roles: ["procurement", "warehouse", "finance"],
    input: z.object({ search, show: nullish(z.enum(["open", "draft", "late", "partly_received", "to_pay"])) }),
    run: async (t, i) => {
      const open = ["draft", "approved", "sent", "accepted", "in_procurement", "ready_to_ship"],
        p = await reads.purchaseOrders(t.actor, {
          search: i.search,
          needs: i.show === "to_pay" ? "due" : null,
          status: { open, late: open, draft: ["draft"], partly_received: ["partially_received"], to_pay: undefined }[
            i.show ?? "to_pay"
          ],
        }),
        rows =
          i.show === "late" ? p.rows.filter((o) => o.expected_ship_date && o.expected_ship_date < today()) : p.rows,
        word = await statusWord(t, "purchase_order"),
        names = {
          open: "Open purchase orders",
          draft: "Draft purchase orders",
          late: "Late purchase orders",
          partly_received: "Partly received orders",
          to_pay: "Orders with a payment due",
        };
      return table(i.show ? names[i.show] : "Purchase orders", rows, {
        columns: [
          ["Order", (o) => o.number],
          ["Supplier", (o) => o.supplier_name],
          ["Total", (o) => cash(o.total_minor, o.currency), true],
          ["Received", (o) => `${o.accepted} of ${o.units}`, true],
          ["Ships", (o) => day(o.expected_ship_date)],
          ["Status", (o) => word(o.status)],
        ],
        id: (o) => o.id,
        href: (o) => `/admin/purchase-orders/${o.id}`,
        empty: i.show === "late" ? "No order is late." : "No order fits.",
        cut: p.more,
        more: { label: "Open purchase orders", href: "/admin/purchase-orders" },
      });
    },
  }),
  reading({
    name: "get_bills",
    module: "Purchasing",
    title: "Show supplier bills",
    about: "Supplier bills. show: unpaid (approved and still owed), waiting (to check or approve), overdue, paid.",
    roles: ["finance", "procurement"],
    input: z.object({
      search,
      supplier: nullish(record("Supplier")),
      show: nullish(z.enum(["unpaid", "waiting", "overdue", "paid"])),
    }),
    run: async (t, i) => {
      const owed = ["approved", "partially_paid"],
        waiting = ["submitted", "matched", "on_hold"],
        sets = { unpaid: [...waiting, ...owed], waiting, overdue: [...waiting, ...owed], paid: ["paid"] },
        supplier = i.supplier ? await pickSupplier(t, i.supplier) : null,
        p = await reads.bills(t.actor, {
          search: i.search,
          supplier: supplier?.id,
          status: i.show && sets[i.show],
        }),
        rows = i.show === "overdue" ? p.rows.filter((b) => b.due_date && b.due_date < today()) : p.rows,
        word = await statusWord(t, "supplier_bill"),
        sum = new Map<string, number>();
      const left = (b: (typeof rows)[number]) => b.total_minor - b.credited_minor - b.paid_minor;
      for (const b of rows) sum.set(b.currency, (sum.get(b.currency) ?? 0) + left(b));
      const found = table(i.show ? `${words(i.show)} bills` : "Bills", rows, {
        columns: [
          ["Bill", (b) => b.number],
          ["Supplier", (b) => b.supplier_name],
          ["Still owed", (b) => cash(left(b), b.currency), true],
          ["Due", (b) => day(b.due_date)],
          ["Status", (b) => word(b.status)],
        ],
        id: (b) => b.id,
        alert: (b) => b.status !== "paid" && Boolean(b.due_date && b.due_date < today()),
        href: (b) => `/admin/bills/${b.id}`,
        empty: "No bill fits.",
        cut: p.more,
        more: { label: "Open bills", href: "/admin/bills" },
      });
      if (rows.length && i.show !== "paid" && !p.more)
        found.parts.unshift(say(`You still owe ${[...sum].map(([c, n]) => cash(n, c)).join(" and ")} on these.`));
      return found;
    },
  }),
  // Shipping in
  reading({
    name: "get_shipments",
    module: "Shipping",
    title: "Show shipments from suppliers",
    about:
      "Shipments on their way from suppliers. show: moving, late (past the expected day), due_today, arrived (to count), to_cost (no final landed cost).",
    roles: ["procurement", "warehouse", "finance"],
    input: z.object({ search, show: nullish(z.enum(["moving", "late", "due_today", "arrived", "to_cost"])) }),
    run: async (t, i) => {
      const moving = ["dispatched", "in_transit", "customs_clearance", "released"],
        p = await reads.shipments(t.actor, {
          search: i.search,
          needs: i.show === "to_cost" ? "cost" : i.show === "arrived" ? "receive" : null,
          status: ["moving", "late", "due_today"].includes(i.show ?? "") ? moving : undefined,
        }),
        now = today(),
        rows = p.rows.filter((h) =>
          i.show === "late"
            ? h.expected_at && h.expected_at < now
            : i.show === "due_today"
              ? h.expected_at === now
              : true,
        ),
        word = await statusWord(t, "shipment"),
        names = {
          moving: "Shipments on the way",
          late: "Late shipments",
          due_today: "Arriving today",
          arrived: "Arrived and not counted",
          to_cost: "Shipments without a final cost",
        };
      return table(i.show ? names[i.show] : "Shipments", rows, {
        columns: [
          ["Shipment", (h) => h.number],
          ["Supplier", (h) => h.supplier_name],
          ["Units", (h) => h.units, true],
          ["Tracking", (h) => [h.carrier, h.tracking_number].filter(Boolean).join(" ") || "None"],
          ["Expected", (h) => day(h.expected_at)],
          ["Status", (h) => word(h.status)],
        ],
        id: (h) => h.id,
        alert: (h) => Boolean(h.expected_at && h.expected_at < now && moving.includes(h.status)),
        href: (h) => `/admin/shipments/${h.id}`,
        empty: "No shipment fits.",
        cut: p.more,
        more: { label: "Open shipments", href: "/admin/shipments" },
      });
    },
  }),
  reading({
    name: "calculate_landed_cost",
    module: "Pricing",
    title: "Show landed cost",
    about:
      "What a unit of each product really cost in dollars with freight and duty. Give a shipment or a product, or neither for all.",
    roles: ["procurement", "finance", "sales"],
    input: z.object({ shipment: nullish(record("Shipment")), product: nullish(record("Product")) }),
    run: async (t, i) => {
      if (i.shipment) {
        const h = await reads.shipment(t.actor, (await pickShipment(t, i.shipment)).id);
        return h.run
          ? table(`Landed cost of ${h.number}${h.run.status === "final" ? "" : ", not final"}`, h.run_lines, {
              columns: [
                ["Product", (l) => l.name],
                ["SKU", (l) => l.sku],
                ["Each", (l) => usd(Math.round(Number(l.unit_cost_minor))), true],
              ],
              href: () => `/admin/shipments/${h.id}`,
              empty: "",
            })
          : {
              parts: [
                say(
                  `${h.number} has no landed cost yet. It is worked out after the goods are counted and the charges are in.`,
                ),
                ...steps(h.guide),
              ],
              data: { shipment: h.number, landed_cost: null, ...next(h.guide) },
            };
      }
      const product = i.product ? await pickProduct(t, i.product) : null,
        rows = (await reads.pricing(t.actor)).rows.filter((r) => !product || r.product_id === product.id);
      return table("Landed cost", rows, {
        columns: [
          ["Product", (r) => (r.title && r.title !== r.name ? `${r.name}, ${r.title}` : r.name)],
          ["SKU", (r) => r.sku],
          ["Each", (r) => (r.cost ? usd(Math.round(Number(r.cost))) : "No cost yet"), true],
          ["State", (r) => (r.cost ? (r.final ? "Final" : "Estimate") : "")],
        ],
        id: (r) => r.variant_id,
        href: (r) => `/admin/products/${r.product_id}`,
        empty: "No product has a cost yet.",
        more: { label: "Open pricing", href: "/admin/pricing" },
      });
    },
  }),
  // Pricing
  reading({
    name: "calculate_selling_price",
    module: "Pricing",
    title: "Work out a selling price",
    about:
      "The selling price that leaves a target margin after payment fees and shipping, or the margin a given price or discount leaves. It changes nothing. Without a product it answers for every product with stock or a price. margin_percent is what the person said, such as 40.",
    roles: ["sales", "finance"],
    input: z.object({
      product: nullish(record("Product")),
      margin_percent: nullish(z.number().min(1).max(95)),
      price: nullish(money),
      discount_percent: nullish(z.number().min(0).max(95)),
    }),
    run: async (t, i) => {
      const { rows, settings } = await reads.pricing(t.actor),
        product = i.product ? await pickProduct(t, i.product) : null,
        mine = rows.filter((r) => (product ? r.product_id === product.id : r.cost && (r.on_hand || r.price_minor))),
        bp = i.margin_percent ? Math.round(i.margin_percent * 100) : undefined,
        price_minor = i.price === undefined ? undefined : cents(i.price),
        discount_bp = i.discount_percent ? Math.round(i.discount_percent * 100) : undefined;
      if (price_minor !== undefined && !product) throw invalid("Say which product this price is for.");
      const out = [];
      for (const r of mine.slice(0, 60)) {
        if (!r.cost) {
          out.push({ r, q: null });
          continue;
        }
        // A question about a margin asks for a price. A question about a price asks for a margin.
        const q = await costing.quotePrice(t.actor, r.variant_id, {
          target_margin_bp: bp,
          price_minor: price_minor ?? (bp ? undefined : (r.price_minor ?? undefined)),
          discount_bp,
        });
        out.push({ r, q });
      }
      const wanted = (bp ?? settings.targetMarginBp) / 100;
      return table(price_minor === undefined ? `Prices for a ${wanted}% margin` : "What this price leaves", out, {
        columns: [
          ["Product", (x) => (x.r.title && x.r.title !== x.r.name ? `${x.r.name}, ${x.r.title}` : x.r.name)],
          ["Landed cost", (x) => (x.r.cost ? usd(Math.round(Number(x.r.cost))) : "No cost yet"), true],
          ["Price now", (x) => usd(x.r.price_minor) || "None", true],
          price_minor === undefined
            ? ["Suggested price", (x) => (x.q ? usd(x.q.suggested_price_minor) : ""), true]
            : ["This price", () => usd(price_minor), true],
          [
            price_minor === undefined ? "Margin now" : "Margin",
            (x) =>
              x.q && (price_minor !== undefined || x.r.price_minor)
                ? `${((price_minor === undefined ? (x.r.contribution_margin_bp ?? 0) : x.q.result.contributionMarginBp) / 100).toFixed(1)}%`
                : "",
            true,
          ],
        ],
        id: (x) => x.r.variant_id,
        href: (x) => `/admin/products/${x.r.product_id}/edit?step=price`,
        empty: "No product has a landed cost yet, so there is nothing to work with.",
        cut: mine.length > 60,
        more: { label: "Open pricing", href: "/admin/pricing" },
      });
    },
  }),
  reading({
    name: "get_margins",
    module: "Pricing",
    title: "Show thin margins",
    about: "Products whose margin after fees and shipping is under your target (low), or that lose money (below_cost).",
    roles: ["sales", "finance"],
    input: z.object({ show: nullish(z.enum(["low", "below_cost"])) }),
    run: async (t, i) => {
      const { rows, settings } = await reads.pricing(t.actor),
        below = i.show === "below_cost",
        out = rows
          .filter(
            (r) =>
              r.contribution_margin_bp !== null && r.contribution_margin_bp < (below ? 0 : settings.targetMarginBp),
          )
          .sort((a, b) => a.contribution_margin_bp! - b.contribution_margin_bp!);
      return table(below ? "Sold below cost" : `Margin under ${settings.targetMarginBp / 100}%`, out, {
        columns: [
          ["Product", (r) => r.name],
          ["SKU", (r) => r.sku],
          ["Landed cost", (r) => usd(Math.round(Number(r.cost))), true],
          ["Price", (r) => usd(r.price_minor), true],
          ["Margin", (r) => `${(r.contribution_margin_bp! / 100).toFixed(1)}%`, true],
        ],
        id: (r) => r.variant_id,
        alert: (r) => r.contribution_margin_bp! < 0,
        href: (r) => `/admin/products/${r.product_id}/edit?step=price`,
        empty: below ? "Nothing sells below cost." : "Every product with a cost and a price reaches your target.",
        more: { label: "Open pricing", href: "/admin/pricing" },
      });
    },
  }),
  // Customer orders
  reading({
    name: "search_orders",
    module: "Orders",
    title: "Find customer orders",
    about:
      "Customer orders, newest first. Search by number, customer, email or tracking number. show: unpaid, paid, open (paid and not shipped), to_pick, to_pack (paid and not packed yet), to_ship (packed), shipped, late_delivery (shipped more than 7 days ago and not delivered), delivered, problem, cancel (customer asks to cancel). day: today, or from and to. older_than_days keeps only orders placed at least that long ago.",
    roles: ["sales", "fulfillment", "finance", "warehouse"],
    input: z.object({
      search,
      show: nullish(
        z.enum([
          "unpaid",
          "paid",
          "open",
          "to_pick",
          "to_pack",
          "to_ship",
          "shipped",
          "late_delivery",
          "delivered",
          "problem",
          "cancel",
        ]),
      ),
      day: nullish(z.enum(["today", "yesterday"])),
      older_than_days: nullish(z.number().int().min(1).max(365)),
    }),
    run: async (t, i) => {
      const open = ["payment_confirmed", "picking", "packing", "ready_to_ship"],
        status: Record<string, string[]> = {
          unpaid: ["received", "payment_pending"],
          paid: [...open, "shipped", "delivered", "closed"],
          open,
          to_pack: ["payment_confirmed", "picking", "packing"],
          shipped: ["shipped"],
          late_delivery: ["shipped"],
          delivered: ["delivered", "closed"],
        },
        needs: Record<string, string> = {
          to_pick: "pick",
          to_ship: "ship",
          problem: "problem",
          cancel: "cancel",
        },
        at = i.day && periodOf(i.day),
        filter = {
          search: i.search,
          status: status[i.show ?? ""],
          needs: needs[i.show ?? ""] ?? null,
          days: at ? ([at.from, at.to] as [string, string]) : null,
        },
        long = i.show === "late_delivery" ? (i.older_than_days ?? 7) : i.older_than_days,
        rows = long
          ? (await every((page) => reads.orders(t.actor, { ...filter, page }))).filter(
              (o) => localDay(new Date(o.placed_at)) <= daysAgo(long),
            )
          : null,
        p = rows ? { rows, more: false } : await reads.orders(t.actor, filter),
        word = await statusWord(t, "order"),
        names: Record<string, string> = {
          unpaid: "Waiting for payment",
          paid: "Paid orders",
          open: "Paid and not shipped",
          to_pick: "To pick",
          to_pack: "To pack",
          to_ship: "Ready to ship",
          shipped: "Shipped",
          late_delivery: "Slow deliveries",
          delivered: "Delivered",
          problem: "Orders with a problem",
          cancel: "Customers who ask to cancel",
        },
        sets: Record<string, string> = {
          unpaid: "payment",
          open: "to_ship",
          to_pack: "to_ship",
          shipped: "shipped",
          delivered: "delivered",
        },
        q = new URLSearchParams(
          Object.entries({
            q: i.search,
            status: sets[i.show ?? ""],
            needs: needs[i.show ?? ""],
            ...(i.day === "today" ? { day: "today" } : at ? { first: at.from, last: at.to } : {}),
          }).flatMap(([k, v]) => (v ? [[k, v]] : [])),
        ).toString();
      return table(
        [
          names[i.show ?? ""] ?? "Orders",
          at && at.label.toLowerCase(),
          i.older_than_days && `${i.older_than_days} days or older`,
        ]
          .filter(Boolean)
          .join(", "),
        p.rows,
        {
          columns: [
            ["Order", (o) => o.number],
            ["Customer", (o) => o.customer],
            ["Placed", (o) => day(o.placed_at)],
            ["Units", (o) => o.units, true],
            ["Total", (o) => usd(o.total_minor), true],
            ["Status", (o) => word(o.status)],
          ],
          id: (o) => o.id,
          alert: (o) => Boolean(o.exception),
          href: (o) => `/admin/orders/${o.id}`,
          empty: "No order fits.",
          cut: p.more,
          more: { label: "Open orders", href: `/admin/orders${q ? `?${q}` : ""}` },
        },
      );
    },
  }),
  reading({
    name: "get_order",
    module: "Orders",
    title: "Show a customer order and its next step",
    about:
      "One customer order: lines, address, parcels, tracking and what to do next. Gives the ids of lines and parcels.",
    roles: ["sales", "fulfillment", "finance", "warehouse"],
    input: z.object({ order: record("Order") }),
    run: async (t, i) => {
      const o = await reads.order(t.actor, (await pickOrder(t, i.order)).id),
        word = await statusWord(t, "order"),
        track = o.parcels.flatMap((p) => (p.tracking_number ? `${p.carrier} ${p.tracking_number}` : [])).join(", ");
      return {
        parts: [
          {
            kind: "facts",
            title: `Order ${o.number}`,
            rows: [
              ["Customer", o.customer?.name || o.customer?.email || "Not given"],
              ["Items", o.lines.map((l) => `${l.quantity} × ${l.title}`).join(", ")],
              ["Total", usd(o.total_minor)],
              ["Placed", day(o.placed_at)],
              ["Status", word(o.status)],
              ...(track ? [["Tracking", track] as [string, string]] : []),
              ...(o.exception ? [["Problem", o.exception] as [string, string]] : []),
              ["Next", o.guide.recommendedAction?.reason || o.guide.note || "Nothing"],
            ],
            href: `/admin/orders/${o.id}`,
          },
          ...steps(o.guide),
        ],
        data: {
          id: o.id,
          number: o.number,
          status: o.status,
          total: usd(o.total_minor),
          paid: usd(o.paid_minor),
          refunded: usd(o.refunded_minor),
          lines: o.lines.map((l) => ({ id: l.id, title: l.title, sku: l.sku, quantity: l.quantity })),
          parcels: o.parcels.map((p) => ({
            id: p.id,
            status: p.status,
            carrier: p.carrier,
            tracking: p.tracking_number,
          })),
          returns: o.returns.map((r) => ({ id: r.id, number: r.number, status: r.status })),
          ...next(o.guide),
        },
      };
    },
  }),
  reading({
    name: "generate_picking_list",
    module: "Orders",
    title: "Make a picking list",
    about:
      "What to take from the shelf for every order that is paid and not packed, added up by product, with its bins.",
    roles: ["fulfillment", "warehouse", "sales"],
    input: nothing,
    run: async (t) => {
      const orders = await every(
          (page) => reads.orders(t.actor, { status: ["payment_confirmed", "picking"], page }),
          3,
        ),
        stock = await every((page) => reads.stock(t.actor, { page })),
        need = new Map<string, { sku: string; title: string; quantity: number; orders: string[]; bins: string }>();
      for (const o of orders)
        for (const l of (await reads.order(t.actor, o.id)).lines) {
          const s = stock.find((x) => x.sku === l.sku),
            row = need.get(l.sku) ?? { sku: l.sku, title: l.title, quantity: 0, orders: [], bins: s?.bins ?? "" };
          row.quantity += l.quantity;
          row.orders.push(o.number);
          need.set(l.sku, row);
        }
      return table(
        `Picking list for ${orders.length} ${orders.length === 1 ? "order" : "orders"}`,
        [...need.values()],
        {
          columns: [
            ["Product", (r) => r.title],
            ["SKU", (r) => r.sku],
            ["Take", (r) => r.quantity, true],
            ["Bin", (r) => r.bins],
            ["For", (r) => r.orders.join(", ")],
          ],
          empty: "No paid order waits to be picked.",
          more: { label: "Open dispatch", href: "/admin/logistics/dispatch" },
        },
      );
    },
  }),
  // Returns
  reading({
    name: "get_returns",
    module: "Returns",
    title: "Show customer returns",
    about:
      "Customer returns. show: requested (waiting for your answer), to_inspect (arrived, not checked), open (all not finished). Give one return to see its lines.",
    roles: ["sales", "fulfillment", "warehouse", "finance"],
    input: z.object({
      show: nullish(z.enum(["requested", "to_inspect", "open"])),
      return: nullish(record("Return")),
    }),
    run: async (t, i) => {
      const word = await statusWord(t, "customer_return");
      if (i.return) {
        const r = await pickReturn(t, i.return);
        return facts(
          `Return ${r.number}`,
          [
            ["Order", r.order_number],
            ["Items", (r.lines ?? []).map((l) => `${l.quantity} × ${l.title}`).join(", ")],
            ["Reason", r.reason],
            ["Status", word(r.status)],
          ],
          `/admin/orders/${r.order_id}#returns`,
          { id: r.id, order_id: r.order_id, lines: r.lines },
        );
      }
      const sets = {
          requested: ["requested"],
          to_inspect: ["received"],
          open: ["requested", "approved", "received", "inspected"],
        },
        rows = (await reads.returns(t.actor)).filter((r) => !i.show || sets[i.show].includes(r.status));
      return table("Customer returns", rows, {
        columns: [
          ["Return", (r) => r.number],
          ["Order", (r) => r.order_number],
          ["Items", (r) => (r.lines ?? []).map((l) => `${l.quantity} × ${l.title}`).join(", ")],
          ["Reason", (r) => r.reason],
          ["Status", (r) => word(r.status)],
        ],
        id: (r) => r.id,
        href: (r) => `/admin/orders/${r.order_id}#returns`,
        empty: "No return waits.",
        more: { label: "Open returns", href: "/admin/returns" },
      });
    },
  }),
  reading({
    name: "get_refunds",
    module: "Returns",
    title: "Show refunds",
    about: "Refunds to customers. show=pending: sent to the payment company and not confirmed yet.",
    roles: ["sales", "finance"],
    input: z.object({ show: nullish(z.enum(["pending", "completed", "failed"])) }),
    run: async (t, i) => {
      const rows = (await reads.refunds(t.actor)).filter((r) => !i.show || r.status === i.show);
      return table(i.show ? `${words(i.show)} refunds` : "Refunds", rows, {
        columns: [
          ["Order", (r) => r.order_number],
          ["Amount", (r) => usd(r.amount_minor), true],
          ["Reason", (r) => r.reason],
          ["Asked", (r) => day(r.created_at)],
          ["Status", (r) => words(r.status)],
        ],
        id: (r) => r.id,
        href: (r) => `/admin/orders/${r.order_id}`,
        empty: "No refund fits.",
        more: { label: "Open returns", href: "/admin/returns" },
      });
    },
  }),
  // Reports
  reading({
    name: "get_sales_summary",
    module: "Reports",
    title: "Show sales and gross profit",
    about: "Sales, gross profit, refunds and orders for a period. compare=true puts the period before it next to it.",
    roles: ["sales", "finance"],
    input: z.object({ period: z.enum(PERIODS), compare: nullish(z.boolean()) }),
    run: async (t, i) => {
      const p = periodOf(i.period),
        before = i.compare ? periodOf(i.period === "today" ? "yesterday" : "last_month") : null,
        get = async (at: { from: string; to: string }) =>
          (await reads.dashboard(t.actor, { ...whole(), from: at.from, to: at.to })).figures,
        [now, then] = await Promise.all([get(p), before ? get(before) : null]);
      const lines: [string, string][] = [
        ["Sales", "sales"],
        ["Gross profit", "gross_profit"],
        ["After fees and shipping", "contribution"],
        ["Refunds", "refunds"],
      ];
      const label = (f: Record<string, number>, k: string) => usd(f[k] ?? 0),
        margin = (f: Record<string, number>) =>
          f.sales ? `${((100 * (f.gross_profit ?? 0)) / f.sales).toFixed(1)}%` : "No sales";
      if (!then || !before)
        return facts(
          `Sales, ${p.label.toLowerCase()}`,
          [...lines.map(([l, k]) => [l, label(now, k)] as [string, string]), ["Gross margin", margin(now)]],
          "/admin/reports",
          { period: p },
        );
      return {
        parts: [
          {
            kind: "table",
            title: `${p.label} and ${before.label.toLowerCase()}`,
            columns: [{ label: "" }, { label: p.label, right: true }, { label: before.label, right: true }],
            rows: [
              ...lines.map(([l, k]) => ({ cells: [l, label(now, k), label(then, k)] })),
              { cells: ["Gross margin", margin(now), margin(then)] },
            ],
            empty: "",
            more: { label: "Open reports", href: "/admin/reports" },
          },
        ],
        data: Object.fromEntries(
          lines.map(([l, k]) => [l, { [p.label]: label(now, k), [before.label]: label(then, k) }]),
        ),
      };
    },
  }),
  reading({
    name: "get_profitability",
    module: "Reports",
    title: "Compare products by sales and profit",
    about: "What each product sold and left over in a period, best first. order: sales or profit.",
    roles: ["sales", "finance"],
    input: z.object({ period: nullish(z.enum(PERIODS)), order: nullish(z.enum(["sales", "profit"])) }),
    run: async (t, i) => {
      const p = periodOf(i.period ?? "last_30_days"),
        key = i.order === "sales" ? "sales" : "contribution",
        rows = [...(await reads.report(t.actor, { ...whole(), from: p.from, to: p.to })).profit].sort(
          (a, b) => b[key] - a[key],
        ),
        found = table(`Products, ${p.label.toLowerCase()}`, rows, {
          columns: [
            ["Product", (r) => r.title],
            ["Units", (r) => r.units, true],
            ["Sales", (r) => usd(r.sales), true],
            ["Left over", (r) => usd(r.contribution), true],
          ],
          href: (r) => (r.product_id ? `/admin/products/${r.product_id}` : "/admin/reports"),
          empty: "Nothing was sold in this time.",
          more: { label: "Open reports", href: "/admin/reports" },
        });
      if (rows.length > 1)
        found.parts.unshift({
          kind: "chart",
          title: key === "sales" ? "Sales" : "Left over after costs",
          bars: rows.slice(0, 6).map((r) => ({ label: r.title, value: r[key], shown: usd(r[key]) })),
        });
      return found;
    },
  }),
  reading({
    name: "get_recommended_actions",
    module: "Reports",
    title: "Say what to do next",
    about:
      "What to do today or next. With a record open it answers for that record. Otherwise it lists all work that waits, most urgent first, and unfinished forms.",
    input: z.object({ all: nullish(z.boolean()).describe("true: ignore the open record.") }),
    run: async (t, i) => {
      const g = !i.all && t.record ? await guideOf(t).catch(() => null) : null;
      if (g)
        return {
          parts: [
            say(g.recommendedAction ? g.recommendedAction.reason : g.note || "Nothing is left to do here."),
            ...steps(g),
          ],
          data: { record: t.record, ...next(g) },
        };
      return work(t);
    },
  }),
  reading({
    name: "get_briefing",
    module: "Reports",
    title: "Sum up the day",
    about: "The day in numbers and what is left for tomorrow.",
    input: nothing,
    run: async (t) => {
      const now = today(),
        { figures: f } = await reads.dashboard(t.actor, { ...whole(), from: now, to: now }),
        rows = (
          [
            ["Orders today", f.orders_today, String],
            ["Sales", f.sales, usd],
            ["Gross profit", f.gross_profit, usd],
            ["Waiting to ship", f.orders_to_ship, String],
            ["Open returns", f.returns_open, String],
            ["Products running low", f.stock_low, String],
          ] as [string, number | undefined, (n: number) => string][]
        ).flatMap(([l, v, show]) => (v === undefined ? [] : [[l, show(v)] as [string, string]]));
      return join(facts("Today", rows, "/admin"), await work(t));
    },
  }),
  // Finding the way
  reading({
    name: "get_drafts",
    module: "Everywhere",
    title: "Show unfinished forms",
    about:
      "Forms the person started and saved for later: purchases, suppliers, orders and shipments. Gives draft ids to go on with.",
    roles: ["procurement", "warehouse"],
    input: nothing,
    run: (t) => unfinished(t),
  }),
  reading({
    name: "get_choices",
    module: "Settings",
    title: "Show categories and product fields",
    about:
      "The categories, product fields and their choices, collections and warehouses that exist. Look here before adding one.",
    input: z.object({ of: z.enum(["categories", "product_fields", "warehouses", "collections"]) }),
    run: async (t, i) => {
      if (i.of === "categories") {
        const all = await config.categories(t.actor);
        return table("Categories", all, {
          columns: [
            ["Category", (c) => c.name],
            ["Inside", (c) => all.find((x) => x.id === c.parent_id)?.name ?? ""],
          ],
          id: (c) => c.id,
          empty: "There is no category yet.",
          more: { label: "Open categories", href: "/admin/categories" },
        });
      }
      if (i.of === "product_fields") {
        const { fields } = await config.configuration(t.actor, "product");
        return table("Product fields", fields, {
          columns: [
            ["Field", (f) => f.label],
            ["Kind", (f) => words(f.kind)],
            [
              "Choices",
              (f) =>
                f.choices
                  .filter((c) => c.active)
                  .map((c) => c.label)
                  .join(", "),
            ],
          ],
          id: (f) => f.id,
          empty: "There is no field yet.",
          more: { label: "Open fields", href: "/admin/settings/fields" },
        });
      }
      if (i.of === "collections")
        return table("Collections", await config.collections(t.actor), {
          columns: [["Collection", (c) => c.name]],
          id: (c) => c.id,
          empty: "There is no collection yet.",
          more: { label: "Open collections", href: "/admin/collections" },
        });
      const o = await reads.options(t.actor);
      return table("Warehouses and bins", o.bins, {
        columns: [
          ["Bin", (b) => b.label],
          ["Warehouse", (b) => o.warehouses.find((w) => w.id === b.warehouse_id)?.name ?? ""],
        ],
        id: (b) => b.id,
        empty: "There is no bin yet.",
        more: { label: "Open warehouses", href: "/admin/settings/warehouses" },
      });
    },
  }),
  reading({
    name: "open_page",
    module: "Everywhere",
    title: "Open a screen",
    about:
      "Opens a screen. Use it when the person asks to open, show or go to a screen, or must do something there by hand.",
    input: z.object({ page: z.enum(Object.keys(PAGES) as [PageKey, ...PageKey[]]) }),
    run: async (_t, i) => {
      const [label, href] = PAGES[i.page];
      return { parts: [{ kind: "links", links: [{ label, href }], open: true }], data: { opened: label } };
    },
  }),
  reading({
    name: "open_record",
    module: "Everywhere",
    title: "Open a record",
    about:
      "Opens one record, or a form about it. form: photos, price, details, options, website and preview are for a product; receive, charges and documents for a shipment; return, refund and cancel for an order; payment for a purchase order or bill.",
    input: z.object({
      type: z.enum(["product", "supplier", "purchase_order", "shipment", "bill", "order", "return"]),
      record: record("Record"),
      form: nullish(
        z.enum([
          "photos",
          "price",
          "details",
          "options",
          "website",
          "preview",
          "receive",
          "charges",
          "documents",
          "payment",
          "return",
          "refund",
          "cancel",
        ]),
      ),
    }),
    run: async (t, i) => {
      const [label, href] = await place(t, i.type, i.record);
      const steps = ["photos", "price", "details", "options", "website"],
        to =
          i.type === "product" && i.form === "preview"
            ? `${href}/preview`
            : i.type === "product" && i.form && steps.includes(i.form)
              ? `${href}/edit?step=${i.form}`
              : i.form && SPOT[i.form] && !href.includes("#")
                ? `${href}#${SPOT[i.form]}`
                : href;
      return {
        parts: [{ kind: "links", links: [{ label: `Open ${label}`, href: to }], open: true }],
        data: { opened: label },
      };
    },
  }),
];
export default looking;

/** Where a form stands on its record's page. */
const SPOT: Record<string, string> = {
  receive: "lines",
  charges: "costs",
  documents: "documents",
  payment: "payments",
  refund: "payments",
  return: "returns",
};
const whole = () => ({
  from: daysAgo(29),
  to: today(),
  category: null,
  product: null,
  supplier: null,
  warehouse: null,
});
const facts = (title: string, rows: [string, string][], href?: string, more: object = {}): Found => ({
  parts: [{ kind: "facts", title, rows, ...(href ? { href } : {}) }],
  data: { ...more, ...Object.fromEntries(rows) },
});
async function place(t: Talk, type: string, said: string): Promise<[string, string]> {
  switch (type) {
    case "product": {
      const p = await pickProduct(t, said);
      return [p.name, `/admin/products/${p.id}`];
    }
    case "supplier": {
      const s = await pickSupplier(t, said);
      return [s.name, `/admin/suppliers/${s.id}`];
    }
    case "purchase_order": {
      const o = await pickPurchaseOrder(t, said);
      return [o.number, `/admin/purchase-orders/${o.id}`];
    }
    case "shipment": {
      const h = await pickShipment(t, said);
      return [h.number, `/admin/shipments/${h.id}`];
    }
    case "bill": {
      const b = await pickBill(t, said);
      return [b.number, `/admin/bills/${b.id}`];
    }
    case "return": {
      const r = await pickReturn(t, said);
      return [r.number, `/admin/orders/${r.order_id}#returns`];
    }
    default: {
      const o = await pickOrder(t, said);
      return [`order ${o.number}`, `/admin/orders/${o.id}`];
    }
  }
}
async function guideOf(t: Talk): Promise<Guide | null> {
  const { type, id } = t.record!;
  if (type === "product") return (await products.editor(t.actor, id)).guide;
  const get = {
    supplier: reads.supplier,
    purchase_order: reads.purchaseOrder,
    shipment: reads.shipment,
    bill: reads.bill,
    order: reads.order,
  }[type];
  return get ? (await get(t.actor, id)).guide : null;
}
async function unfinished(t: Talk): Promise<Found> {
  const FORM = {
    quick_purchase: "/admin/purchase-orders/quick",
    supplier: "/admin/suppliers/new",
    purchase_order: "/admin/purchase-orders/new",
    shipment: "/admin/shipments/new",
  } as Record<string, string>;
  return table("Unfinished forms", await drafts.list(t.actor), {
    columns: [
      ["Form", (d) => d.title || words(d.kind)],
      ["Kind", (d) => words(d.kind)],
      ["Saved", (d) => day(d.updated_at)],
    ],
    id: (d) => d.id,
    href: (d) => `${FORM[d.kind]}?draft=${d.id}`,
    empty: "Nothing is unfinished.",
  });
}
async function work(t: Talk): Promise<Found> {
  const waiting = await reads.nextSteps(t.actor),
    list = table("What waits for you", waiting, {
      columns: [
        ["What", (w) => `${w.count} ${w.label}`],
        ["Do", (w) => w.action],
      ],
      href: (w) => w.href,
      empty: "Nothing waits for you right now.",
    });
  if (!t.actor.roles.some((r) => ["admin", "procurement", "warehouse"].includes(r))) return list;
  const later = await unfinished(t);
  return (later.data as { count: number }).count ? join(list, later) : list;
}
