import Link from "next/link";
import { Find, Head, money, one, pageOf, Pages, Status, Table, Tabs, time, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Orders" };
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  to_ship: ["payment_confirmed", "picking", "packing", "ready_to_ship"],
  picking: ["picking"],
  payment: ["received", "payment_pending"],
  shipped: ["shipped"],
  delivered: ["delivered", "closed"],
  cancelled: ["cancelled"],
};
export default async function Orders({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    { rows, more } = await read(actor, (tx) =>
      views.orders(tx, {
        status: SETS[status],
        search: q,
        page: pageOf(s),
        exception: one(s, "problem") === "1",
        day: one(s, "day"),
      }),
    );
  return (
    <div className="stack">
      <Head title="Orders">
        <a className="btn plain" href="/api/v1/orders/picking-list" target="_blank" rel="noopener">
          Picking list PDF
        </a>
        <a className="btn plain" href={`/api/v1/orders/export${status === "to_ship" ? "?scope=to_ship" : ""}`}>
          Download CSV
        </a>
      </Head>
      <Tabs
        path="/admin/orders"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["to_ship", "To fulfill"],
          ["picking", "Picking"],
          ["payment", "Waiting for payment"],
          ["shipped", "Shipped"],
          ["delivered", "Delivered"],
          ["cancelled", "Cancelled"],
        ]}
      />
      <Find value={q} label="Order, customer or tracking number" keep={{ status }} />
      <Table
        rows={rows}
        id={(o) => o.id}
        empty="No orders here. Paid Shopify orders appear by themselves."
        columns={[
          {
            label: "Order",
            cell: (o) => (
              <>
                <Link href={`/admin/orders/${o.id}`}>{o.external_name || o.number}</Link>
                <br />
                <span className="soft">{o.external_name && o.number}</span>
              </>
            ),
          },
          { label: "Customer", cell: (o) => o.customer },
          {
            label: "Status",
            cell: (o) => (
              <>
                <Status value={o.status} />
                {o.exception && (
                  <>
                    <br />
                    <span className="error small">{o.exception}</span>
                  </>
                )}
              </>
            ),
          },
          { label: "Payment", cell: (o) => <Status value={o.payment_status} /> },
          { label: "Units", right: true, cell: (o) => o.units },
          { label: "Total", right: true, cell: (o) => money(o.total_minor, o.currency) },
          { label: "Placed", cell: (o) => time(o.placed_at) },
        ]}
      />
      <Pages path="/admin/orders" search={s} more={more} />
    </div>
  );
}
