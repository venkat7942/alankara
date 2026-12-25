import Link from "next/link";
import { daysAgo, timezone, today } from "@alankara/shared/utilities/dates";
import Icon from "@/components/Icon";
import HomeChat, { AskAbout } from "@/components/assistant/HomeChat";
import { choices } from "@/components/options";
import { day, one, Ring, Section, Table, usd, type Search } from "@/components/ui";
import Unfinished from "@/components/Unfinished";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { productList } from "./products/list";

export const metadata = { title: "Dashboard" };
/** What you start most often, with the roles that may do it. */
const QUICK: [label: string, href: string, ...roles: string[]][] = [
  ["Add product", "/admin/products/new", "sales", "procurement"],
  ["Quick purchase", "/admin/purchase-orders/quick", "procurement"],
  ["Add supplier", "/admin/suppliers/new", "procurement"],
  ["Create purchase order", "/admin/purchase-orders/new", "procurement"],
  ["Add shipment", "/admin/shipments/new", "procurement"],
  ["Receive goods", "/admin/shipments?needs=receive", "warehouse"],
  ["Publish products", "/admin/products?needs=publish", "sales"],
  ["Fulfill orders", "/admin/orders?status=to_ship", "fulfillment"],
];

function greeting(name: string) {
  const hour = Number(new Date().toLocaleString("en-US", { timeZone: timezone(), hour: "numeric", hourCycle: "h23" })),
    part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  // Without a name in the account there is only the email address, which is no way to greet someone.
  return name && !name.includes("@") ? `${part}, ${name}` : part;
}
export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams;
  const now = today(),
    ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)),
    id = (v: string) => (/^[0-9a-f-]{36}$/i.test(v) ? v : null);
  const f = {
    from: ok(one(s, "from")) ? one(s, "from") : now,
    to: ok(one(s, "to")) ? one(s, "to") : now,
    category: one(s, "category") || null,
    product: id(one(s, "product")),
    supplier: id(one(s, "supplier")),
    warehouse: id(one(s, "warehouse")),
  };
  const [{ figures: d, best, slow }, { categories, products, suppliers, ...o }, reorder, steps, drafts] =
      await Promise.all([
        api.get("/dashboard", { query: f }),
        choices(),
        api.get("/inventory/stock", { query: { low: 1 } }),
        api.get("/next-steps"),
        productList({ website: "draft", sort: "edited" }),
      ]),
    warehouses = o.warehouses.map((w) => ({ id: w.value, name: w.label }));
  const can = (...r: string[]) => actor.roles.some((x) => ["admin", "auditor", ...r].includes(x));
  const q = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => Boolean(e[1]))),
    report = `/admin/reports?${q}`;
  const tile = (n: string | number, label: string, href: string, alert = false) => (
    <Link key={label} href={href} className={alert && n ? "alert" : ""}>
      <b>{n}</b>
      {label}
    </Link>
  );
  const main = (icon: string, n: string | number, label: string, href: string, alert = false) => (
    <Link key={label} href={href} className={alert && n ? "alert" : ""}>
      <Icon name={icon} />
      <b>{n}</b>
      {label}
    </Link>
  );
  const periods: [string, string, string][] = [
      ["Today", now, now],
      ["Yesterday", daysAgo(1), daysAgo(1)],
      ["Last 7 days", daysAgo(6), now],
      ["This month", `${now.slice(0, 7)}-01`, now],
    ],
    period = periods.find(([, from, to]) => from === f.from && to === f.to)?.[0] ?? "Custom",
    at = (from: string, to: string) => {
      const next = new URLSearchParams(q);
      next.set("from", from);
      next.set("to", to);
      return `/admin?${next}`;
    },
    span = `&first=${f.from}&last=${f.to}`,
    may = (...r: string[]) => actor.roles.some((x) => ["admin", ...r].includes(x));
  const low = d.stock_low! + d.stock_out!,
    seesOrders = can("sales", "fulfillment", "finance"),
    pick = (name: string, label: string, rows: { id: string; name: string }[], v: string | null) => (
      <label key={name} className="field">
        {label}
        <select name={name} defaultValue={v ?? ""}>
          <option value="">All</option>
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <div className="stack wide">
      <h1>{greeting(actor.label)}</h1>
      <HomeChat />
      <nav className="row" aria-label="Quick actions">
        {QUICK.filter(([, , ...roles]) => may(...roles)).map(([label, href]) => (
          <Link key={label} className="btn plain" href={href}>
            {label}
          </Link>
        ))}
        <a className="btn plain" href="/" target="_blank" rel="noopener">
          View website
        </a>
      </nav>
      <div className="halves">
        <Section title="Recommended next steps">
          {steps.length ? (
            <ol className="steps-list">
              {steps.map((x, i) => (
                <li key={x.key}>
                  <b>{x.count}</b>
                  <span>
                    {x.label}{" "}
                    <AskAbout what={x.label} text={`${x.count} ${x.label}. Which ones, and what should I do first?`} />
                  </span>
                  <Link
                    className={`btn ${i ? "plain" : "main"}`}
                    href={x.href}
                    aria-label={`${x.action}: ${x.count} ${x.label}`}
                  >
                    {x.action}
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="soft">Nothing waits for you.</p>
          )}
        </Section>
        <Unfinished
          title="Continue where you left off"
          products={may("sales", "procurement") ? drafts.rows.slice(0, 4) : []}
          empty="Nothing is half done."
        />
      </div>
      <div className="stack tight">
        <h2>{period === "Custom" ? `${day(f.from)} to ${day(f.to)}` : period}</h2>
        <nav className="tabs" aria-label="Dates">
          {periods.map(([label, from, to]) => (
            <Link key={label} href={at(from, to)} aria-current={label === period ? "page" : undefined} scroll={false}>
              {label}
            </Link>
          ))}
        </nav>
        <details open={period === "Custom" || Boolean(f.warehouse || f.category || f.product || f.supplier)}>
          <summary className="link">Other dates and filters</summary>
          <form className="filters">
            {pick("warehouse", "Warehouse", warehouses, f.warehouse)}
            <label className="field">
              From
              <input type="date" name="from" defaultValue={f.from} />
            </label>
            <label className="field">
              To
              <input type="date" name="to" defaultValue={f.to} />
            </label>
            <button className="btn plain">Apply</button>
            <div className="fields">
              {pick(
                "category",
                "Category",
                categories.map((c) => ({ id: c, name: c })),
                f.category,
              )}
              {pick("product", "Product", products, f.product)}
              {pick("supplier", "Supplier", suppliers, f.supplier)}
            </div>
          </form>
        </details>
      </div>
      <div className="stats main-stats">
        {seesOrders && main("logistics", d.to_fulfill!, "orders to ship", "/admin/orders?status=to_ship")}
        {main("suppliers", d.in_transit!, "shipments on the way", "/admin/shipments?status=moving")}
        {main("low", low, "low-stock products", "/admin/inventory?low=1", true)}
        {can("finance", "procurement") && main("bills", usd(d.bills_owed), "bills to pay", "/admin/bills?status=owed")}
        {can("sales", "finance") && (
          <>
            {main("sales", usd(d.sales), "sales after refunds, before tax", report)}
            {main("reports", usd(d.contribution), "profit after fees and shipping", report)}
          </>
        )}
      </div>
      <div className="halves">
        {seesOrders && (
          <Section title="Orders in this period">
            <Ring
              unit="orders"
              parts={[
                ["Waiting for payment", d.orders_unpaid!, "quiet", `/admin/orders?status=payment${span}`],
                ["To ship", d.orders_to_ship!, "wait", `/admin/orders?status=to_ship${span}`],
                ["On the way", d.orders_moving!, "move", `/admin/orders?status=shipped${span}`],
                ["Delivered", d.orders_delivered!, "done", `/admin/orders?status=delivered${span}`],
              ]}
            />
          </Section>
        )}
        <Section title="Stock now">
          <Ring
            unit="products"
            parts={[
              ["Enough", d.stock_ok!, "done", "/admin/inventory?level=ok"],
              ["Low", d.stock_low!, "wait", "/admin/inventory?level=low"],
              ["Out of stock", d.stock_out!, "stop", "/admin/inventory?level=out"],
            ]}
          />
        </Section>
      </div>
      <div className="halves">
        {can("sales", "finance") && (
          <Section title="Best sellers">
            <Table
              rows={best}
              id={(r) => r.product_id ?? r.title}
              empty="No sales in this period."
              columns={[
                {
                  label: "Product",
                  cell: (r) =>
                    r.product_id ? <Link href={`/admin/products/${r.product_id}`}>{r.title}</Link> : r.title,
                },
                { label: "Units", right: true, cell: (r) => r.units },
                { label: "Sales", right: true, cell: (r) => usd(r.sales) },
                { label: "Profit", right: true, cell: (r) => usd(r.contribution) },
              ]}
            />
          </Section>
        )}
        <Section title="Reorder soon">
          <Table
            rows={reorder.rows.slice(0, 5)}
            id={(r) => r.variant_id + r.warehouse}
            empty="Nothing is low."
            columns={[
              { label: "Product", cell: (r) => <Link href={`/admin/products/${r.product_id}`}>{r.name}</Link> },
              { label: "Free", right: true, cell: (r) => r.available },
              { label: "On order", right: true, cell: (r) => r.incoming },
            ]}
          />
          {reorder.rows.length > 5 && <Link href="/admin/inventory?low=1">See all low stock</Link>}
        </Section>
      </div>
      <Section title="Also going on">
        <div className="stats">
          {tile(d.pending_pos!, "purchase orders in progress", "/admin/purchase-orders?status=open")}
          {can("finance", "procurement") &&
            tile(d.bills_waiting!, "bills to match or approve", "/admin/bills?status=waiting")}
          {seesOrders && (
            <>
              {tile(d.orders_today!, "orders today", "/admin/orders?day=today")}
              {tile(d.returns_open!, "open returns", "/admin/returns?open=1")}
            </>
          )}
          {can("sales") && tile(d.to_publish!, "products not in Shopify", "/admin/shopify")}
          {can("finance") && tile(d.books_waiting!, "events waiting for Books", "/admin/books?status=waiting")}
          {can("finance", "sales") &&
            tile(d.shopify_failures!, "Shopify or email failures", "/admin/shopify/messages", true)}
          {can("finance") && tile(d.books_failures!, "Books failures", "/admin/books?status=problem", true)}
        </div>
      </Section>
      <Section title="Money and stock">
        <div className="stats">
          {can("sales", "finance") && (
            <>
              {tile(usd(d.gross_profit), "gross profit", report)}
              {tile(
                d.sales! > 0 ? `${((d.contribution! / d.sales!) * 100).toFixed(1)}%` : "0%",
                "contribution margin",
                report,
              )}
              {tile(usd(d.refunds), "refunds, before tax", "/admin/returns")}
              {tile(usd(d.purchases), "ordered from suppliers", "/admin/purchase-orders")}
            </>
          )}
          {tile(d.on_hand!, "units on hand", "/admin/inventory")}
          {tile(usd(d.value), "stock value at landed cost", report)}
          {can("finance", "procurement") && tile(usd(d.advances), "supplier advances not used yet", "/admin/payments")}
        </div>
      </Section>
      {can("sales", "finance") && (
        <Section title="Slowest in stock">
          <Table
            rows={slow}
            id={(r) => r.product_id}
            empty="Nothing in stock."
            columns={[
              { label: "Product", cell: (r) => <Link href={`/admin/products/${r.product_id}`}>{r.name}</Link> },
              { label: "Sold", right: true, cell: (r) => r.sold },
              { label: "On hand", right: true, cell: (r) => r.on_hand },
            ]}
          />
        </Section>
      )}
    </div>
  );
}
