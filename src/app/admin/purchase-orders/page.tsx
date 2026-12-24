import Link from "next/link";
import { day, Find, Head, money, one, pageOf, Pages, Status, Table, Tabs, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Purchase orders" };
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  open: ["approved", "sent", "accepted", "in_procurement", "ready_to_ship"],
  draft: ["draft"],
  shipped: ["shipped", "partially_received"],
  received: ["received"],
  closed: ["closed", "cancelled", "rejected"],
};
export default async function Orders({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await read(actor, (tx) =>
    views.purchaseOrders(tx, { status: SETS[status], search: q, page: pageOf(s) }),
  );
  return (
    <div className="stack">
      <Head title="Purchase orders">
        <Link className="btn" href="/admin/purchase-orders/new">
          New purchase order
        </Link>
      </Head>
      <Tabs
        path="/admin/purchase-orders"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["draft", "Drafts"],
          ["open", "In progress"],
          ["shipped", "Shipped"],
          ["received", "Received"],
          ["closed", "Finished"],
        ]}
      />
      <Find value={q} label="Order number or supplier" keep={{ status }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No purchase orders here."
        columns={[
          { label: "Order", cell: (r) => <Link href={`/admin/purchase-orders/${r.id}`}>{r.number}</Link> },
          { label: "Supplier", cell: (r) => r.supplier_name },
          { label: "Status", cell: (r) => <Status value={r.status} /> },
          { label: "Units", right: true, cell: (r) => r.units },
          { label: "Accepted", right: true, cell: (r) => r.accepted },
          { label: "Total", right: true, cell: (r) => money(r.total_minor, r.currency) },
          { label: "Ship by", cell: (r) => day(r.expected_ship_date) },
        ]}
      />
      <Pages path="/admin/purchase-orders" search={s} more={more} />
    </div>
  );
}
