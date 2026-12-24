import Link from "next/link";
import { day, Head, one, Section, Table, usd, type Search } from "@/components/ui";
import { daysAgo, today } from "@/components/options";
import { env } from "@/config/env";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as reports from "@/repositories/reports";
import { business } from "@/services/common";
export const metadata = { title: "Reports" };
export default async function Reports({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    date = (k: string, fallback: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(one(s, k)) && !Number.isNaN(Date.parse(one(s, k))) ? one(s, k) : fallback,
    id = (k: string) => (/^[0-9a-f-]{36}$/i.test(one(s, k)) ? one(s, k) : null),
    now = today();
  const f = {
    from: date("from", daysAgo(89)),
    to: date("to", now),
    category: one(s, "category") || null,
    product: id("product"),
    supplier: id("supplier"),
    warehouse: id("warehouse"),
    timezone: env().BUSINESS_TIMEZONE,
  };
  const d = await read(actor, async (tx) => ({
      profit: await reports.byProduct(tx, f),
      aging: await reports.aging(tx, f),
      suppliers: await reports.supplierPerformance(tx),
      limit: (await business(tx)).settings.agingDays,
    })),
    total = (k: "sales" | "cogs" | "fees" | "label" | "contribution") => d.profit.reduce((n, r) => n + r[k], 0);
  return (
    <div className="stack wide">
      <Head title="Reports" />
      <form className="fields">
        <label className="field">
          From
          <input type="date" name="from" defaultValue={f.from} />
        </label>
        <label className="field">
          To
          <input type="date" name="to" defaultValue={f.to} />
        </label>
        {(["category", "product", "supplier", "warehouse"] as const).map(
          (k) => f[k] && <input key={k} type="hidden" name={k} value={f[k]} />,
        )}
        <div style={{ alignSelf: "end" }}>
          <button className="btn plain">Show</button>
        </div>
      </form>
      <Section title="Profit by product">
        <p className="soft">
          Sales are after discounts and refunds and before tax. Units not shipped yet are counted at their current cost.
        </p>
        <div className="stats">
          {(
            [
              ["sales", "sales"],
              ["cogs", "product cost"],
              ["fees", "Shopify fees"],
              ["label", "shipping labels"],
              ["contribution", "left over"],
            ] as const
          ).map(([k, l]) => (
            <div key={k}>
              <b>{usd(total(k))}</b>
              {l}
            </div>
          ))}
        </div>
        <Table
          rows={d.profit}
          id={(r) => r.product_id ?? r.title}
          empty="No sales in this period."
          columns={[
            {
              label: "Product",
              cell: (r) => (r.product_id ? <Link href={`/admin/products/${r.product_id}`}>{r.title}</Link> : r.title),
            },
            { label: "Units", right: true, cell: (r) => r.units },
            { label: "Sales", right: true, cell: (r) => usd(r.sales) },
            { label: "Cost", right: true, cell: (r) => usd(r.cogs) },
            { label: "Fees", right: true, cell: (r) => usd(r.fees) },
            { label: "Labels", right: true, cell: (r) => usd(r.label) },
            { label: "Left over", right: true, cell: (r) => usd(r.contribution) },
            {
              label: "Margin",
              right: true,
              cell: (r) => (r.sales > 0 ? `${((r.contribution / r.sales) * 100).toFixed(1)}%` : ""),
            },
          ]}
        />
      </Section>
      <Section title="Stock age">
        <Table
          rows={d.aging}
          id={(r) => r.sku + r.batch_number}
          empty="Nothing in stock."
          columns={[
            {
              label: "Product",
              cell: (r) => (
                <>
                  <Link href={`/admin/products/${r.product_id}`}>{r.name}</Link>
                  <br />
                  <span className="soft">
                    {r.sku}, batch {r.batch_number}
                  </span>
                </>
              ),
            },
            { label: "On hand", right: true, cell: (r) => r.on_hand },
            { label: "Value", right: true, cell: (r) => usd(r.value) },
            {
              label: "Days in stock",
              right: true,
              cell: (r) => <span className={r.days >= d.limit ? "error" : ""}>{r.days}</span>,
            },
            { label: "Last sale", cell: (r) => day(r.last_sale) || "None" },
          ]}
        />
      </Section>
      <Section title="Suppliers">
        <Table
          rows={d.suppliers}
          id={(r) => r.id}
          empty="No suppliers yet."
          columns={[
            { label: "Supplier", cell: (r) => <Link href={`/admin/suppliers/${r.id}`}>{r.name}</Link> },
            { label: "Orders", right: true, cell: (r) => r.orders },
            { label: "Bought", right: true, cell: (r) => usd(r.purchased_usd) },
            {
              label: "Accepted",
              right: true,
              cell: (r) => (r.accepted + r.bad ? `${((r.accepted / (r.accepted + r.bad)) * 100).toFixed(1)}%` : ""),
            },
            { label: "Damaged, rejected, missing", right: true, cell: (r) => r.bad },
            { label: "Shipped late", right: true, cell: (r) => (r.shipped ? `${r.late} of ${r.shipped}` : "") },
          ]}
        />
      </Section>
    </div>
  );
}
