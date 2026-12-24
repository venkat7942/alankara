import Link from "next/link";
import { day, Head, pageOf, Pages, Status, Table, type Search } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Shipments" };
export default async function Shipments({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await supplierPage(),
    s = await searchParams,
    { rows, more } = await read(actor, (tx) => views.shipments(tx, { page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Shipments" />
      <p>Create a shipment from an order that is ready to ship.</p>
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No shipments yet."
        columns={[
          {
            label: "Shipment",
            cell: (r) => (
              <>
                <Link href={`/supplier/shipments/${r.id}`}>{r.number}</Link>
                <br />
                <span className="soft">{r.orders}</span>
              </>
            ),
          },
          { label: "Status", cell: (r) => <Status value={r.status} /> },
          { label: "Units", right: true, cell: (r) => r.units },
          { label: "Tracking", cell: (r) => r.tracking_number || r.airway_bill },
          { label: "Expected", cell: (r) => day(r.expected_at) },
        ]}
      />
      <Pages path="/supplier/shipments" search={s} more={more} />
    </div>
  );
}
