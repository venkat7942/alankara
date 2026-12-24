import Link from "next/link";
import { day, Head, money, pageOf, Pages, Status, Table, type Search } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Your invoices" };
export default async function Bills({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await supplierPage(),
    s = await searchParams,
    { rows, more } = await read(actor, (tx) => views.bills(tx, { page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Your invoices" />
      <p>Send an invoice from its purchase order.</p>
      <Table
        rows={rows}
        id={(b) => b.id}
        empty="No invoices yet."
        columns={[
          {
            label: "Invoice",
            cell: (b) => (
              <>
                <Link href={`/supplier/bills/${b.id}`}>{b.supplier_invoice_number}</Link>
                <br />
                <span className="soft">{b.order_number}</span>
              </>
            ),
          },
          { label: "Status", cell: (b) => <Status value={b.status} /> },
          { label: "Total", right: true, cell: (b) => money(b.total_minor, b.currency) },
          { label: "Paid", right: true, cell: (b) => money(b.paid_minor, b.currency) },
          {
            label: "Still owed",
            right: true,
            cell: (b) =>
              b.status === "rejected" ? "" : money(b.total_minor - b.credited_minor - b.paid_minor, b.currency),
          },
          { label: "Due", cell: (b) => day(b.due_date) },
        ]}
      />
      <Pages path="/supplier/bills" search={s} more={more} />
    </div>
  );
}
