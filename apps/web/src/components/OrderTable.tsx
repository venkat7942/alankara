import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import { opened } from "@/client/lists";
import { money, Status, Table, time, type Search } from "./ui";
/** Customer orders, the same on every page that lists them. `from` is the list to go back to. */
export default function OrderTable({
  rows,
  empty,
  from = {},
}: {
  rows: Answer<"/orders">["rows"];
  empty: string;
  from?: Search;
}) {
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
              <Link href={opened(`/admin/orders/${o.id}`, from)}>{o.external_name || o.number}</Link>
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
