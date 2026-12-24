import Link from "next/link";
import { Head, one, Section, Table, usd, type Search } from "@/components/ui";
import { env } from "@/config/env";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as reports from "@/repositories/reports";
import * as views from "@/repositories/views";

export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams;
  const now = new Date().toLocaleDateString("en-CA", { timeZone: env().BUSINESS_TIMEZONE }),
    ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)),
    id = (v: string) => (/^[0-9a-f-]{36}$/i.test(v) ? v : null);
  const f = {
    from: ok(one(s, "from")) ? one(s, "from") : new Date(Date.parse(now) - 29 * 86400_000).toISOString().slice(0, 10),
    to: ok(one(s, "to")) ? one(s, "to") : now,
    category: one(s, "category") || null,
    product: id(one(s, "product")),
    supplier: id(one(s, "supplier")),
    warehouse: id(one(s, "warehouse")),
    timezone: env().BUSINESS_TIMEZONE,
  };
  const { d, best, slow, categories, products, suppliers, warehouses } = await read(actor, async (tx) => ({
    d: await reports.dashboard(tx, f),
    best: await reports.byProduct(tx, f, 5),
    slow: (await reports.slowMovers(tx, f)).slice(0, 5),
    categories: await views.categories(tx),
    products: await base.list(tx, "products", {}, "name"),
    suppliers: await base.list(tx, "suppliers", {}, "name"),
    warehouses: await base.list(tx, "warehouses", {}, "name"),
  }));
  const can = (...r: string[]) => actor.roles.some((x) => ["admin", "auditor", ...r].includes(x));
  const q = new URLSearchParams(
      Object.entries(f).filter((e): e is [string, string] => Boolean(e[1]) && e[0] !== "timezone"),
    ),
    report = `/admin/reports?${q}`;
  const tile = (n: string | number, label: string, href: string, alert = false) => (
    <Link key={label} href={href} className={alert && n ? "alert" : ""}>
      <b>{n}</b>
      {label}
    </Link>
  );
  return (
    <div className="stack wide">
      <Head title="Home" />
      <form className="fields">
        <label className="field">
          From
          <input type="date" name="from" defaultValue={f.from} />
        </label>
        <label className="field">
          To
          <input type="date" name="to" defaultValue={f.to} />
        </label>
        <label className="field">
          Category
          <select name="category" defaultValue={f.category ?? ""}>
            <option value="">All</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {(
          [
            ["product", "Product", products, f.product],
            ["supplier", "Supplier", suppliers, f.supplier],
            ["warehouse", "Warehouse", warehouses, f.warehouse],
          ] as const
        ).map(([name, label, rows, v]) => (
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
        ))}
        <div style={{ alignSelf: "end" }}>
          <button className="btn plain">Apply filters</button>
        </div>
      </form>
      {can("sales", "finance", "fulfillment", "procurement", "warehouse") && (
        <Section title="Needs action">
          <div className="stats">
            {can("procurement") && (
              <>
                {tile(d.suppliers_waiting!, "suppliers to review", "/admin/suppliers?status=under_review")}
                {tile(d.proposals_waiting!, "proposals to review", "/admin/proposals")}
              </>
            )}
            {tile(d.pending_pos!, "purchase orders in progress", "/admin/purchase-orders?status=open")}
            {tile(d.in_transit!, "shipments on the way", "/admin/shipments?status=moving")}
            {can("finance", "procurement") &&
              tile(d.bills_waiting!, "bills to match or approve", "/admin/bills?status=waiting")}
            {can("sales", "fulfillment", "finance") && (
              <>
                {tile(d.orders_today!, "orders today", "/admin/orders?day=today")}
                {tile(d.to_fulfill!, "orders to fulfill", "/admin/orders?status=to_ship")}
                {tile(d.order_exceptions!, "orders with a problem", "/admin/orders?problem=1", true)}
                {tile(d.returns_open!, "open returns", "/admin/returns")}
              </>
            )}
            {tile(d.low_stock!, "low-stock products", "/admin/inventory?low=1", true)}
            {can("sales") && tile(d.to_publish!, "products not in Shopify", "/admin/shopify")}
            {can("finance") && tile(d.books_waiting!, "events waiting for Books", "/admin/books?status=waiting")}
            {can("finance", "sales") &&
              tile(
                d.failures!,
                "sync failures",
                can("finance") ? "/admin/books?status=problem" : "/admin/shopify",
                true,
              )}
          </div>
        </Section>
      )}
      {can("sales", "finance") && (
        <Section title="Money in this period">
          <div className="stats">
            {tile(usd(d.sales), "sales after refunds, before tax", report)}
            {tile(usd(d.gross_profit), "gross profit", report)}
            {tile(usd(d.contribution), "contribution after fees and shipping", report)}
            {tile(
              d.sales! > 0 ? `${((d.contribution! / d.sales!) * 100).toFixed(1)}%` : "0%",
              "contribution margin",
              report,
            )}
            {tile(usd(d.refunds), "refunds, before tax", "/admin/returns")}
            {tile(usd(d.purchases), "ordered from suppliers", "/admin/purchase-orders")}
          </div>
        </Section>
      )}
      <Section title="Right now">
        <div className="stats">
          {can("warehouse", "procurement", "finance", "sales", "fulfillment") && (
            <>
              {tile(d.on_hand!, "units on hand", "/admin/inventory")}
              {tile(usd(d.value), "stock value at landed cost", "/admin/reports")}
            </>
          )}
          {can("finance", "procurement") && (
            <>
              {tile(usd(d.advances), "supplier advances not used yet", "/admin/payments")}
              {tile(usd(d.bills_owed), "owed on approved bills", "/admin/bills?status=owed")}
            </>
          )}
        </div>
      </Section>
      {can("sales", "finance") && (
        <div className="cols">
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
                { label: "Contribution", right: true, cell: (r) => usd(r.contribution) },
              ]}
            />
          </Section>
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
        </div>
      )}
    </div>
  );
}
