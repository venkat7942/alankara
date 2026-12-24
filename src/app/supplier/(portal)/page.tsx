import Link from "next/link";
import { Head, money, Section, Status, Table } from "@/components/ui";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export default async function Home() {
  await supplierPage();
  const d = await api.get("/supplier/home");
  return (
    <div className="stack wide">
      <Head title={d.name} status={d.status} />
      {["registered", "under_review"].includes(d.status) && (
        <p>We are checking your account. You can add products now. Purchase orders start after approval.</p>
      )}
      {d.status === "suspended" && <p className="error">Your account is suspended. Contact us.</p>}
      <div className="stats">
        <Link href="/supplier/purchase-orders">
          <b>{d.orders.length}</b>orders to work on
        </Link>
        <Link href="/supplier/requests">
          <b>{d.open_requests}</b>requests waiting for your quote
        </Link>
        <Link href="/supplier/products">
          <b>{d.discussions}</b>products being discussed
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
