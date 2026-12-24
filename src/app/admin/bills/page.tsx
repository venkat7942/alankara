import Link from "next/link";
import { today } from "@/components/options";
import { day, Find, Head, money, one, pageOf, Pages, Status, Table, Tabs, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Supplier bills" };
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  waiting: ["submitted", "matched", "on_hold"],
  owed: ["approved", "partially_paid"],
  paid: ["paid"],
};
export default async function Bills({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await read(actor, (tx) =>
      views.bills(tx, { status: SETS[status], search: q, page: pageOf(s) }),
    ),
    now = today();
  return (
    <div className="stack">
      <Head title="Supplier bills" />
      <p>Add a bill from its purchase order. Suppliers can also send them from their portal.</p>
      <Tabs
        path="/admin/bills"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["waiting", "To match or approve"],
          ["owed", "To pay"],
          ["paid", "Paid"],
        ]}
      />
      <Find value={q} label="Bill, invoice number or supplier" keep={{ status }} />
      <Table
        rows={rows}
        id={(b) => b.id}
        empty="No bills here."
        columns={[
          {
            label: "Bill",
            cell: (b) => (
              <>
                <Link href={`/admin/bills/${b.id}`}>{b.number}</Link>
                <br />
                <span className="soft">{b.supplier_invoice_number}</span>
              </>
            ),
          },
          {
            label: "Supplier",
            cell: (b) => (
              <>
                {b.supplier_name}
                <br />
                <span className="soft">{b.order_number}</span>
              </>
            ),
          },
          { label: "Status", cell: (b) => <Status value={b.status} /> },
          { label: "Total", right: true, cell: (b) => money(b.total_minor, b.currency) },
          {
            label: "Still owed",
            right: true,
            cell: (b) =>
              ["rejected", "paid"].includes(b.status)
                ? ""
                : money(b.total_minor - b.credited_minor - b.paid_minor, b.currency),
          },
          {
            label: "Due",
            cell: (b) => (
              <span className={b.due_date < now && !["paid", "rejected"].includes(b.status) ? "error" : ""}>
                {day(b.due_date)}
              </span>
            ),
          },
        ]}
      />
      <Pages path="/admin/bills" search={s} more={more} />
    </div>
  );
}
