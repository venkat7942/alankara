import Link from "next/link";
import { day, Head, money, pageOf, Pages, Status, Table, type Search } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Purchase orders" };
export default async function Orders({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await supplierPage(),
    s = await searchParams,
    { rows, more } = await read(actor, (tx) => views.purchaseOrders(tx, { page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Purchase orders" />
      <Table
        rows={rows}
        id={(o) => o.id}
        empty="Orders we send you appear here."
        columns={[
          { label: "Order", cell: (o) => <Link href={`/supplier/purchase-orders/${o.id}`}>{o.number}</Link> },
          { label: "Status", cell: (o) => <Status value={o.status} /> },
          { label: "Units", right: true, cell: (o) => o.units },
          { label: "Total", right: true, cell: (o) => money(o.total_minor, o.currency) },
          { label: "Ship by", cell: (o) => day(o.expected_ship_date) },
        ]}
      />
      <Pages path="/supplier/purchase-orders" search={s} more={more} />
    </div>
  );
}
