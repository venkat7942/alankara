import Link from "next/link";
import { day, Find, Head, one, pageOf, Pages, Status, Table, Tabs, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Inbound shipments" };
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  moving: ["dispatched", "in_transit", "customs_clearance", "released"],
  preparing: ["preparing"],
  delivered: ["delivered"],
  inspected: ["inspected"],
};
export default async function Shipments({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    { rows, more } = await read(actor, (tx) =>
      views.shipments(tx, { status: SETS[status], search: q, page: pageOf(s) }),
    );
  return (
    <div className="stack">
      <Head title="Inbound shipments">
        <Link className="btn" href="/admin/shipments/new">
          New shipment
        </Link>
      </Head>
      <Tabs
        path="/admin/shipments"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["preparing", "Preparing"],
          ["moving", "On the way"],
          ["delivered", "To receive"],
          ["inspected", "Received"],
        ]}
      />
      <Find value={q} label="Shipment, tracking or airway bill" keep={{ status }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No shipments here."
        columns={[
          {
            label: "Shipment",
            cell: (r) => (
              <>
                <Link href={`/admin/shipments/${r.id}`}>{r.number}</Link>
                <br />
                <span className="soft">{r.orders}</span>
              </>
            ),
          },
          { label: "Supplier", cell: (r) => r.supplier_name },
          {
            label: "Status",
            cell: (r) => (
              <>
                <Status value={r.status} />
                {r.exception_note && (
                  <>
                    <br />
                    <span className="error">{r.exception_note}</span>
                  </>
                )}
              </>
            ),
          },
          { label: "Units", right: true, cell: (r) => r.units },
          {
            label: "Tracking",
            cell: (r) => (
              <>
                {r.carrier}
                <br />
                <span className="soft">{r.tracking_number || r.airway_bill}</span>
              </>
            ),
          },
          { label: "Expected", cell: (r) => day(r.expected_at) },
        ]}
      />
      <Pages path="/admin/shipments" search={s} more={more} />
    </div>
  );
}
