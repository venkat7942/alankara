import Waiting from "@/components/Waiting";
import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import KeepScroll from "@/components/KeepScroll";
import Unfinished from "@/components/Unfinished";
import { day, Find, Head, one, pageOf, Pages, Status, Table, Tabs, type Column, type Search } from "@/components/ui";
import { columnsOf } from "@/client/columns";
import { opened } from "@/client/lists";
import { staffPage } from "@/client/session";
import { shipmentList } from "./list";
export const metadata = { title: "Inbound shipments" };
export default async function Shipments({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    { rows, more } = await shipmentList({ ...s, page: String(pageOf(s)) });
  const cells: Record<string, Column<Answer<"/shipments">["rows"][number]>> = {
    number: {
      label: "Shipment",
      cell: (r) => (
        <>
          <Link href={opened(`/admin/shipments/${r.id}`, s)}>{r.number}</Link>
          <br />
          <span className="soft">{r.orders}</span>
        </>
      ),
    },
    supplier: { label: "Supplier", cell: (r) => r.supplier_name },
    status: {
      label: "Status",
      cell: (r) => (
        <>
          <Status value={r.status} entity="shipment" />
          {r.exception_note && (
            <>
              <br />
              <span className="error">{r.exception_note}</span>
            </>
          )}
        </>
      ),
    },
    units: { label: "Units", right: true, cell: (r) => r.units },
    carrier: {
      label: "Travels with",
      cell: (r) => (
        <>
          {r.carried_by || r.carrier}
          <br />
          <span className="soft">{r.tracking_number || r.airway_bill}</span>
        </>
      ),
    },
    expected: { label: "Expected", cell: (r) => day(r.expected_at) },
  };
  return (
    <div className="stack">
      <KeepScroll />
      <Head title="Inbound shipments">
        <Link className="btn" href="/admin/shipments/new">
          New shipment
        </Link>
      </Head>
      <Unfinished kinds={["shipment"]} />
      <Waiting list="shipments" s={s} />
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
      <Find value={q} label="Shipment, tracking or airway bill" keep={{ status, needs: one(s, "needs") }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty={
          status || q ? (
            <>
              No shipment fits. <Link href="/admin/shipments">Show all shipments</Link>
            </>
          ) : (
            <>
              Nothing on its way. <Link href="/admin/shipments/new">Make the first shipment</Link>
            </>
          )
        }
        columns={await columnsOf("shipment", cells)}
      />
      <Pages path="/admin/shipments" search={s} more={more} />
    </div>
  );
}
