import Link from "next/link";
import { day, Head, pageOf, Pages, Status, Table, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export const metadata = { title: "Shipments" };
export default async function Shipments({ searchParams }: { searchParams: Promise<Search> }) {
  await supplierPage();
  const s = await searchParams,
    { rows, more } = await api.get("/supplier/shipments", { query: { page: pageOf(s) } });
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
