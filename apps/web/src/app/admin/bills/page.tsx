import Waiting from "@/components/Waiting";
import Link from "next/link";
import { today } from "@alankara/shared/utilities/dates";
import { day, Find, Head, money, one, pageOf, Pages, Status, Table, Tabs, type Search } from "@/components/ui";
import { staffPage } from "@/client/session";
import { opened } from "@/client/lists";
import KeepScroll from "@/components/KeepScroll";
import { billList } from "./list";
export const metadata = { title: "Supplier bills" };
export default async function Bills({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await billList({ ...s, page: String(pageOf(s)) }),
    now = today();
  return (
    <div className="stack">
      <KeepScroll />
      <Head title="Supplier bills" />
      <p>Add a bill from its purchase order. Suppliers can also send them from their portal.</p>
      <Waiting list="bills" s={s} />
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
      <Find value={q} label="Bill, invoice number or supplier" keep={{ status, needs: one(s, "needs") }} />
      <Table
        rows={rows}
        id={(b) => b.id}
        empty="No bills here."
        columns={[
          {
            label: "Bill",
            cell: (b) => (
              <>
                <Link href={opened(`/admin/bills/${b.id}`, s)}>{b.number}</Link>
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
          { label: "Status", cell: (b) => <Status value={b.status} entity="supplier_bill" /> },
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
