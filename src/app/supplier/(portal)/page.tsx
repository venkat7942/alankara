import Link from "next/link";
import { Head, money, Section, Status, Table } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export default async function Home() {
  const actor = await supplierPage(),
    d = await read(actor, async (tx) => ({
      s: (await base.find(tx, "suppliers", { id: actor.supplierId }))!,
      orders: (await views.purchaseOrders(tx, { status: ["sent", "accepted", "in_procurement", "ready_to_ship"] }))
        .rows,
      requests: (await views.requests(tx, {})).rows.filter((r) => r.status === "open" && !r.quotes),
      talks: (await views.proposals(tx, { status: ["negotiating"] })).rows,
      balance: await views.supplierBalance(tx, actor.supplierId),
    }));
  return (
    <div className="stack wide">
      <Head title={d.s.name} status={d.s.status} />
      {["registered", "under_review"].includes(d.s.status) && (
        <p>We are checking your account. You can add products now. Purchase orders start after approval.</p>
      )}
      {d.s.status === "suspended" && <p className="error">Your account is suspended. Contact us.</p>}
      <div className="stats">
        <Link href="/supplier/purchase-orders">
          <b>{d.orders.length}</b>orders to work on
        </Link>
        <Link href="/supplier/requests">
          <b>{d.requests.length}</b>requests waiting for your quote
        </Link>
        <Link href="/supplier/products">
          <b>{d.talks.length}</b>products being discussed
        </Link>
        {d.balance.map((b) => (
          <Link key={b.currency} href="/supplier/bills">
            <b>{money(b.billed - b.credited - (b.paid - b.advances), b.currency)}</b>owed to you on approved invoices
          </Link>
        ))}
      </div>
      <Section title="Orders to work on">
        <Table
          rows={d.orders}
          id={(o) => o.id}
          empty="No open orders."
          columns={[
            { label: "Order", cell: (o) => <Link href={`/supplier/purchase-orders/${o.id}`}>{o.number}</Link> },
            { label: "Status", cell: (o) => <Status value={o.status} /> },
            { label: "Units", right: true, cell: (o) => o.units },
            { label: "Total", right: true, cell: (o) => money(o.total_minor, o.currency) },
          ]}
        />
      </Section>
    </div>
  );
}
