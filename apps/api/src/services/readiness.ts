import { connected } from "@/config/env";
import * as base from "@/repositories/base";
import { ask, inBatch, write, type Tx } from "@/repositories/db";
import * as demoRepo from "@/repositories/demo";
import * as repo from "@/repositories/readiness";
import * as siteRepo from "@/repositories/site";
import { notFound } from "@/utilities/errors";
import { formatMoney } from "@alankara/shared/utilities/money";
import type { Actor } from "@alankara/shared/types/actor";
import * as checkout from "./checkout";
import { audit, business, requireRole } from "./common";
import * as acts from "./demo/acts";
import { allowed } from "./demo/generate";
import { SCENARIOS, type Checked, type Link, type Stage } from "./demo/scenarios";
import * as site from "./site";

/**
 * Is the business ready? Every check reads the real records and changes nothing. A check that cannot be made from here
 * says so instead of passing.
 */
type Kind = "website" | "inventory" | "orders" | "finance";
type Outcome = "passed" | "failed" | "blocked" | "not_tested";
type Answer = { outcome: Outcome; message: string; rows?: repo.Found[] };
type Check = {
  key: string;
  module: string;
  kinds: Kind[];
  title: string;
  severity: "blocker" | "warning" | "info";
  resolution: string;
  role: string;
  /** The page where it is put right. */
  fix: (r?: repo.Found) => string;
  run: (tx: Tx) => Promise<Answer>;
};
export const MODULES = [
  "Organization setup",
  "Supplier setup",
  "Product catalog",
  "Category configuration",
  "Inventory",
  "Pricing",
  "Website publication",
  "Product filters",
  "Search",
  "Shopping cart",
  "Checkout",
  "Payments",
  "Fulfillment",
  "Returns",
  "Financial integration",
  "Notifications",
  "Security",
  "Mobile responsiveness",
  "Performance",
  "Data integrity",
];
const PAGE: Record<string, (id: string) => string> = {
  product: (id) => `/admin/products/${id}`,
  supplier: (id) => `/admin/suppliers/${id}`,
  order: (id) => `/admin/orders/${id}`,
  supplier_bill: (id) => `/admin/bills/${id}`,
};
const at = (path: string) => (r?: repo.Found) => (r && r.id && PAGE[r.type]?.(r.id)) || path;
/** A check that lists the records that fail it. */
const none =
  (q: repo.Question, fine: string) =>
  async (tx: Tx): Promise<Answer> => {
    const f = await repo.find(tx, q);
    if (!f.total) return { outcome: "passed", message: fine };
    return {
      outcome: "failed",
      message: f.total === 1 ? "1 record needs attention." : `${f.total} records need attention.`,
      rows: f.rows,
    };
  };
const passed = (message: string): Answer => ({ outcome: "passed", message }),
  failed = (message: string): Answer => ({ outcome: "failed", message }),
  blocked = (message: string): Answer => ({ outcome: "blocked", message });
const all = () => site.catalog(site.queryOf(new URLSearchParams()));

const CHECKS: Check[] = [
  {
    key: "profile",
    module: "Organization setup",
    kinds: [],
    title: "The business has an address and an email address",
    severity: "blocker",
    resolution: "Fill in the business profile.",
    role: "Administrator",
    fix: at("/admin/settings"),
    run: none("profile", "Both are filled in."),
  },
  {
    key: "warehouse",
    module: "Organization setup",
    kinds: ["inventory"],
    title: "A main warehouse is set up",
    severity: "blocker",
    resolution: "Add a warehouse and make it the main one.",
    role: "Administrator",
    fix: at("/admin/settings/warehouses"),
    run: none("warehouse", "The main warehouse has a shelf."),
  },
  {
    key: "rate",
    module: "Organization setup",
    kinds: ["finance"],
    title: "Exchange rates are not older than 30 days",
    severity: "warning",
    resolution: "Add the rate of today.",
    role: "Finance",
    fix: at("/admin/settings"),
    run: none("rate", "Every currency in use has a recent rate."),
  },
  {
    key: "supplier_contact",
    module: "Supplier setup",
    kinds: [],
    title: "Suppliers can be reached",
    severity: "warning",
    resolution: "Add an email address or a phone number.",
    role: "Procurement",
    fix: at("/admin/suppliers"),
    run: none("supplier_contact", "Every supplier has an email address or a phone number."),
  },
  {
    key: "supplier_review",
    module: "Supplier setup",
    kinds: [],
    title: "No supplier waits for a review",
    severity: "info",
    resolution: "Open the supplier and decide.",
    role: "Procurement",
    fix: at("/admin/suppliers"),
    run: none("supplier_review", "Nobody waits."),
  },
  {
    key: "product_facts",
    module: "Product catalog",
    kinds: ["website"],
    title: "Products in stock have a photo and a description",
    severity: "warning",
    resolution: "Add what is missing, then publish.",
    role: "Sales",
    fix: at("/admin/products"),
    run: none("product_facts", "Every product in stock is complete."),
  },
  {
    key: "no_category",
    module: "Product catalog",
    kinds: ["website"],
    title: "Every product has a category",
    severity: "warning",
    resolution: "Choose a category.",
    role: "Sales",
    fix: at("/admin/products"),
    run: none("no_category", "Every product has one."),
  },
  {
    key: "empty_category",
    module: "Category configuration",
    kinds: ["website"],
    title: "Every category holds a published product",
    severity: "info",
    resolution: "Publish a product in it, or switch the category off.",
    role: "Sales",
    fix: at("/admin/categories"),
    run: none("empty_category", "Every category holds something."),
  },
  {
    key: "negative",
    module: "Inventory",
    kinds: ["inventory"],
    title: "No stock is below zero or held twice",
    severity: "blocker",
    resolution: "Count the shelf and correct the stock.",
    role: "Warehouse",
    fix: at("/admin/inventory"),
    run: none("negative", "No stock is below zero."),
  },
  {
    key: "low",
    module: "Inventory",
    kinds: ["inventory"],
    title: "Published products are above their reorder level",
    severity: "warning",
    resolution: "Order more, or lower the reorder level.",
    role: "Procurement",
    fix: at("/admin/inventory"),
    run: none("low", "Everything is above its level."),
  },
  {
    key: "no_price",
    module: "Pricing",
    kinds: ["website"],
    title: "Everything on sale has a price",
    severity: "blocker",
    resolution: "Set a price and publish again.",
    role: "Sales",
    fix: at("/admin/pricing"),
    run: none("no_price", "Every size and color on sale has a price."),
  },
  {
    key: "below_cost",
    module: "Pricing",
    kinds: ["website", "finance"],
    title: "Nothing sells at or below its cost",
    severity: "warning",
    resolution: "Raise the price, or end the sale.",
    role: "Sales",
    fix: at("/admin/pricing"),
    run: none("below_cost", "Every price is above the cost."),
  },
  {
    key: "live",
    module: "Website publication",
    kinds: ["website"],
    title: "Every published product has a version on the website",
    severity: "blocker",
    resolution: "Publish the product again.",
    role: "Sales",
    fix: at("/admin/products"),
    run: none("not_live", "Every published product is on the website."),
  },
  {
    key: "two_live",
    module: "Website publication",
    kinds: ["website"],
    title: "No product is on the website twice",
    severity: "blocker",
    resolution: "Publish the product again.",
    role: "Sales",
    fix: at("/admin/products"),
    run: none("two_live", "Each product is there once."),
  },
  {
    key: "pages",
    module: "Website publication",
    kinds: ["website"],
    title: "The home page, the menu and the four policy pages are published",
    severity: "blocker",
    resolution: "Publish them in Website. Ask your lawyer for the text of the policies.",
    role: "Administrator",
    fix: at("/admin/website"),
    run: async (tx) => {
      const live = await siteRepo.content(tx),
        missing = [
          ...["home", "navigation"].filter((k) => !live.has(k)),
          ...["shipping", "returns", "privacy", "terms"].filter(
            (k) => !(live.get(k)?.data as { body?: string } | undefined)?.body,
          ),
        ];
      return missing.length ? failed(`Not published yet: ${missing.join(", ")}.`) : passed("All are published.");
    },
  },
  {
    key: "filters",
    module: "Product filters",
    kinds: ["website"],
    title: "Each filter shows as many products as it says",
    severity: "blocker",
    resolution: "Publish the products again. If it stays, tell your developer.",
    role: "Developer",
    fix: at("/admin/categories"),
    run: async () => {
      const r = await all(),
        wrong: string[] = [];
      let asked = 0;
      for (const f of r.filters)
        for (const o of f.choices.filter((x) => x.count).slice(0, 6)) {
          asked++;
          const got = (await site.catalog(site.queryOf(new URLSearchParams({ [`f.${f.key}`]: o.value })))).total;
          if (got !== o.count) wrong.push(`${f.label} ${o.label} says ${o.count} and shows ${got}`);
        }
      if (!asked) return { outcome: "not_tested", message: "Nothing is published, so there is nothing to filter." };
      return wrong.length ? failed(`${wrong.join(". ")}.`) : passed(`${asked} filter choices were tried and agree.`);
    },
  },
  {
    key: "search",
    module: "Search",
    kinds: ["website"],
    title: "Every product is found by its exact SKU",
    severity: "blocker",
    resolution: "Publish the product again.",
    role: "Sales",
    fix: at("/admin/products"),
    run: async () => {
      const wrong: string[] = [];
      let tried = 0;
      for (let page = 1, pages = 1; page <= pages; page++) {
        const r = await site.catalog(site.queryOf(new URLSearchParams({ page: String(page) })));
        pages = r.pages;
        for (const p of r.products) {
          tried++;
          const full = await site.product(p.slug),
            sku = "variants" in full ? full.variants[0]?.sku : undefined,
            found = sku ? (await site.catalog(site.queryOf(new URLSearchParams({ q: sku })))).products : [];
          if (!found.some((x) => x.id === p.id)) wrong.push(p.name);
        }
      }
      if (!tried) return { outcome: "not_tested", message: "Nothing is published, so there is nothing to search." };
      return wrong.length
        ? failed(`Not found: ${wrong.join(", ")}.`)
        : passed(`${tried} products were searched for and found.`);
    },
  },
  {
    key: "cart",
    module: "Shopping cart",
    kinds: ["website", "orders"],
    title: "A product in stock can be put in the cart",
    severity: "blocker",
    resolution: "Look at the product's checklist.",
    role: "Sales",
    fix: at("/admin/products"),
    run: async () => {
      const [p] = (await site.catalog(site.queryOf(new URLSearchParams("stock=1")))).products;
      if (!p) return failed("No published product is in stock.");
      const page = await site.product(p.slug),
        v = "variants" in page ? page.variants.find((x) => x.buy === "ok") : undefined;
      if (!v) return failed(`${p.name} is in stock, but cannot be bought.`);
      const c = await checkout.cart([{ variant_id: v.id, quantity: 1 }]);
      return c.ready && c.subtotal_minor === v.price_minor
        ? passed(`${p.name} costs ${formatMoney(c.subtotal_minor, "USD")} in the cart, as on its page.`)
        : failed(`${p.name} has another price in the cart.`);
    },
  },
  {
    key: "checkout",
    module: "Checkout",
    kinds: ["website", "orders"],
    title: "Customers can pay through Shopify",
    severity: "blocker",
    resolution: "Connect a Shopify development store and place a test order there.",
    role: "Administrator",
    fix: at("/admin/settings/connections"),
    run: async () =>
      connected.checkout()
        ? {
            outcome: "not_tested",
            message: "Shopify is connected. A real test order proves that it works; this check cannot place one.",
          }
        : blocked("Shopify checkout is not connected. Only the practice checkout was used, and it takes no money."),
  },
  {
    key: "paid",
    module: "Payments",
    kinds: ["orders", "finance"],
    title: "What an order says is paid equals its payments",
    severity: "blocker",
    resolution: "Open the order and compare it with the payment company.",
    role: "Finance",
    fix: at("/admin/orders"),
    run: none("unpaid_mismatch", "Every paid order agrees with its payments."),
  },
  {
    key: "late",
    module: "Fulfillment",
    kinds: ["orders"],
    title: "Paid orders are shipped within 3 days",
    severity: "warning",
    resolution: "Pick, pack and ship the order.",
    role: "Fulfillment",
    fix: at("/admin/orders"),
    run: none("late", "No paid order is late."),
  },
  {
    key: "exception",
    module: "Fulfillment",
    kinds: ["orders"],
    title: "No order has a problem",
    severity: "blocker",
    resolution: "Open the order and follow its next step.",
    role: "Sales",
    fix: at("/admin/orders"),
    run: none("exception", "No order has a problem."),
  },
  {
    key: "weight",
    module: "Fulfillment",
    kinds: ["orders", "inventory"],
    title: "Everything on sale has a weight",
    severity: "warning",
    resolution: "Weigh it and save the weight.",
    role: "Warehouse",
    fix: at("/admin/products"),
    run: none("no_weight", "Everything on sale has a weight."),
  },
  {
    key: "return_rule",
    module: "Returns",
    kinds: ["orders"],
    title: "A return window is set",
    severity: "warning",
    resolution: "Decide how many days customers have, and save it.",
    role: "Administrator",
    fix: at("/admin/settings"),
    run: none("return_rule", "Customers can ask for a return themselves."),
  },
  {
    key: "slow_return",
    module: "Returns",
    kinds: ["orders"],
    title: "Returns are finished within 7 days",
    severity: "warning",
    resolution: "Open the order and take the next step of the return.",
    role: "Sales",
    fix: at("/admin/orders"),
    run: none("slow_return", "No return is waiting too long."),
  },
  {
    key: "books",
    module: "Financial integration",
    kinds: ["finance"],
    title: "Druthion Books is connected",
    severity: "blocker",
    resolution: "Agree the way in with the Books team, then add its address and signing key.",
    role: "Administrator",
    fix: at("/admin/settings/connections"),
    run: async (tx) => {
      const w = await repo.waiting(tx);
      return connected.books()
        ? w.failed
          ? failed(`${w.failed} messages failed.`)
          : passed(`${w.pending} events are waiting and none failed.`)
        : blocked(`Books is not connected. ${w.pending} events wait for it.`);
    },
  },
  {
    key: "bill_hold",
    module: "Financial integration",
    kinds: ["finance"],
    title: "No supplier bill is on hold",
    severity: "warning",
    resolution: "Ask for a credit, or accept the difference.",
    role: "Finance",
    fix: at("/admin/bills"),
    run: none("bill_hold", "No bill is on hold."),
  },
  {
    key: "email",
    module: "Notifications",
    kinds: ["orders"],
    title: "Email can be sent",
    severity: "blocker",
    resolution: "Connect Resend and check the sender's domain.",
    role: "Administrator",
    fix: at("/admin/settings/connections"),
    run: async () =>
      connected.email()
        ? { outcome: "not_tested", message: "Email is connected. Send yourself one to prove that it arrives." }
        : blocked("Email is not connected. Messages are written down and wait."),
  },
  {
    key: "open_tables",
    module: "Security",
    kinds: [],
    title: "Every table has row rules",
    severity: "blocker",
    resolution: "Add the missing rule in a migration.",
    role: "Developer",
    fix: at("/admin/audit"),
    run: none("open_tables", "Row rules are on for every table."),
  },
  {
    key: "visitor_rights",
    module: "Security",
    kinds: [],
    title: "A visitor cannot reach a table directly",
    severity: "blocker",
    resolution: "Take the right away in a migration.",
    role: "Developer",
    fix: at("/admin/audit"),
    run: none("visitor_rights", "A visitor has no right on any table."),
  },
  {
    key: "mobile",
    module: "Mobile responsiveness",
    kinds: ["website"],
    title: "Screens fit a phone",
    severity: "warning",
    resolution: "Run the browser tests (npm run test:e2e).",
    role: "Developer",
    fix: at("/admin/website"),
    run: async () => ({
      outcome: "not_tested",
      message: "The server cannot see a screen. The browser tests check this.",
    }),
  },
  {
    key: "speed",
    module: "Performance",
    kinds: ["website"],
    title: "The shop page is ready within a second",
    severity: "warning",
    resolution: "Run it again. If it stays slow, tell your developer.",
    role: "Developer",
    fix: at("/admin/website"),
    run: async () => {
      const t = performance.now();
      const r = await all();
      const ms = Math.round(performance.now() - t);
      return ms <= 1000
        ? passed(`${r.total} products were listed in ${ms} ms, without the way to the customer.`)
        : failed(`Listing ${r.total} products took ${ms} ms.`);
    },
  },
  {
    key: "shelf_gap",
    module: "Data integrity",
    kinds: ["inventory"],
    title: "Stock equals its history",
    severity: "blocker",
    resolution: "Tell your developer. Do not correct it by hand.",
    role: "Developer",
    fix: at("/admin/inventory"),
    run: none("shelf_gap", "Every product agrees with its history."),
  },
  {
    key: "totals",
    module: "Data integrity",
    kinds: ["finance", "inventory"],
    title: "Every total agrees with the records behind it",
    severity: "blocker",
    resolution: "Tell your developer. Do not correct it by hand.",
    role: "Developer",
    fix: at("/admin/reports"),
    run: async (tx) => {
      const t = await repo.totals(tx),
        wrong = t.filter((x) => x.a !== x.b);
      return wrong.length
        ? failed(wrong.map((x) => `${x.label}: ${x.from} give ${x.a}, ${x.also} give ${x.b}`).join(". ") + ".")
        : passed(`${t.length} totals were each worked out twice and agree.`);
    },
  },
];

type Result = Parameters<typeof base.insert<"readiness_results">>[2];
export async function run(actor: Actor, kind: "all" | Kind) {
  requireRole(actor);
  const made = await write(actor, (tx) => base.insert(tx, "readiness_runs", { kind, created_by: actor.userId }));
  const results: Result[] = [];
  for (const c of CHECKS.filter((x) => kind === "all" || x.kinds.includes(kind))) {
    // One check that breaks must not hide the others.
    const a = await ask((tx) => c.run(tx)).catch((e: Error): Answer =>
      failed(`The check itself stopped: ${e.message}`),
    );
    const shared = {
      run_id: made.id,
      check_key: c.key,
      module: c.module,
      title: c.title,
      severity: c.severity,
      outcome: a.outcome,
      role: c.role,
      resolution: a.outcome === "passed" ? "" : c.resolution,
    };
    for (const r of a.rows?.length ? a.rows : [undefined])
      results.push({
        ...shared,
        entity_type: r?.type ?? "",
        entity_id: r?.id ?? "",
        entity_name: r?.name ?? "",
        message: r?.message ?? a.message,
        fix_path: a.outcome === "passed" ? "" : c.fix(r),
        evidence: { summary: a.message },
      });
  }
  await write(actor, async (tx) => {
    for (const r of results) await base.insert(tx, "readiness_results", r);
    await base.update(tx, "readiness_runs", made.id, { finished_at: new Date() });
    await audit(tx, actor, "readiness.checked", "readiness_run", made.id, { kind });
  });
  return result(made.id);
}
export async function overview() {
  const { runs, demo } = await ask(async (tx) => ({
    runs: await repo.lastRuns(tx),
    demo: (await business(tx)).is_demo,
  }));
  return { modules: MODULES, is_demo: demo, runs, scenarios: SCENARIOS.map((s) => ({ n: s.n, title: s.title })) };
}
export const result = (id: string) =>
  ask(async (tx) => {
    const run = await base.find(tx, "readiness_runs", { id });
    if (!run) throw notFound("That check");
    const batch = run.batch_id ? await base.find(tx, "demo_batches", { id: run.batch_id }) : null;
    return {
      ...run,
      progress: batch && { status: batch.status, done: batch.done, total: batch.total },
      results: await base.list(tx, "readiness_results", { run_id: id }, "check_key"),
    };
  });

/** Plays the chosen scenarios with sample records of their own. The page asks again until all are done. */
export async function simulate(actor: Actor, id: string, scenarios: number[]) {
  requireRole(actor);
  await allowed();
  const chosen = scenarios.length ? [...new Set(scenarios)].sort((a, b) => a - b) : SCENARIOS.map((s) => s.n);
  await write(actor, async (tx) => {
    await base.advisoryLock(tx, "sample data");
    if (await base.find(tx, "readiness_runs", { id })) return;
    const batch = await base.insert(tx, "demo_batches", {
      kind: "simulation",
      label: "Business simulation",
      options: { scenarios: chosen },
      total: chosen.length,
      created_by: actor.userId,
    });
    await base.insert(tx, "readiness_runs", { id, kind: "simulation", batch_id: batch.id, created_by: actor.userId });
    await audit(tx, actor, "simulation.started", "readiness_run", id, { scenarios: chosen });
  });
  return result(id);
}
export async function carryOn(actor: Actor, id: string, seconds = 15) {
  requireRole(actor);
  await allowed();
  const run = await ask((tx) => base.find(tx, "readiness_runs", { id }));
  if (!run?.batch_id) throw notFound("That simulation");
  const batch = await write(actor, (tx) => demoRepo.claim(tx, run.batch_id!));
  if (!batch) return result(id);
  const { scenarios } = batch.options as { scenarios: number[] },
    end = Date.now() + seconds * 1000,
    key = batch.id.slice(0, 4);
  let done = batch.done,
    stage = batch.state as Partial<Stage>;
  if (!stage.bin) stage = await inBatch(batch.id, () => acts.stage(acts.crew(actor), key));
  while (done < scenarios.length && Date.now() < end) {
    const row = await play(actor, scenarios[done]!, batch.id, key, stage as Stage);
    done++;
    await write(actor, async (tx) => {
      await base.insertOnce(tx, "readiness_results", { ...row, run_id: id });
      await demoRepo.progress(tx, batch.id, done, stage);
    });
  }
  await write(actor, async (tx) => {
    if (done < scenarios.length) return demoRepo.release(tx, batch.id);
    await base.update(tx, "readiness_runs", id, { finished_at: new Date() });
    return demoRepo.finish(tx, batch.id, "ready");
  });
  return result(id);
}
const show = (v: unknown) =>
  typeof v === "string"
    ? v
    : typeof v === "object" && v
      ? Object.entries(v)
          .map(([k, x]) => `${k.replace("_", " ")} ${x}`)
          .join(", ")
      : v === true
        ? "yes"
        : v === false
          ? "no"
          : String(v);
async function play(actor: Actor, n: number, batch: string, key: string, at: Stage): Promise<Omit<Result, "run_id">> {
  const s = SCENARIOS.find((x) => x.n === n)!,
    checks: Checked[] = [],
    links: Link[] = [],
    from = Date.now();
  let stopped = "";
  try {
    await inBatch(batch, () =>
      s.play({
        c: acts.crew(actor),
        actor,
        at,
        key,
        check: (what, actual, expected) =>
          checks.push({ what, expected: show(expected), actual: show(actual), ok: show(expected) === show(actual) }),
        link: (name, path) => links.push({ name, path }),
      }),
    );
  } catch (e) {
    console.error(JSON.stringify({ job: "simulation", scenario: n, error: (e as Error).message }));
    stopped = `It stopped: ${(e as Error).message}`;
  }
  const wrong = checks.filter((c) => !c.ok),
    ok = !stopped && !wrong.length && checks.length > 0;
  return {
    check_key: `scenario_${String(n).padStart(2, "0")}`,
    module: "Business simulation",
    title: s.title,
    severity: "blocker",
    outcome: ok ? "passed" : "failed",
    message: ok
      ? `${checks.length} of ${checks.length} results are as expected.`
      : stopped || `${wrong.length} of ${checks.length} results differ.`,
    resolution: ok ? "" : "Read the results that differ and tell your developer.",
    role: ok ? "" : "Developer",
    evidence: {
      actor: s.actor,
      before: s.before,
      steps: s.steps,
      workflow: s.workflow,
      tasks: s.tasks,
      stock: s.stock,
      money: s.money,
      checks,
      links,
      seconds: Math.round((Date.now() - from) / 100) / 10,
      stopped,
    },
  };
}
