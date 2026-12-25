import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import { money, Status, Table, time } from "./ui";
/** Customer orders, the same on every page that lists them. */
export default function OrderTable({ rows, empty }: { rows: Answer<"/orders">["rows"]; empty: string }) {
  return (
    <Table
      rows={rows}
      id={(o) => o.id}
      empty={empty}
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
              <Status value={o.status} entity="order" />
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
        { label: "Tracking", cell: (o) => o.tracking },
        { label: "Units", right: true, cell: (o) => o.units },
        { label: "Total", right: true, cell: (o) => money(o.total_minor, o.currency) },
        { label: "Placed", cell: (o) => time(o.placed_at) },
      ]}
    />
  );
}
