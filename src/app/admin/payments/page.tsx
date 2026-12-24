import Link from "next/link";
import { day, Head, money, pageOf, Pages, Table, usd, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Supplier payments" };
export default async function Payments({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    { rows, more } = await read(actor, (tx) => views.payments(tx, { page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Supplier payments" />
      <p>A list of payments you made at your bank and wrote down here. Record one from its purchase order or bill.</p>
      <Table
        rows={rows}
        id={(p) => p.id}
        empty="No payments recorded."
        columns={[
          { label: "Record", cell: (p) => p.number },
          { label: "Paid on", cell: (p) => day(p.paid_on) },
          { label: "Supplier", cell: (p) => p.supplier_name },
          {
            label: "For",
            cell: (p) =>
              p.bill_id ? (
                <Link href={`/admin/bills/${p.bill_id}`}>Bill on {p.order_number}</Link>
              ) : (
                <Link href={`/admin/purchase-orders/${p.purchase_order_id}`}>Advance on {p.order_number}</Link>
              ),
          },
          {
            label: "Bank reference",
            cell: (p) => (
              <>
                {p.reference}
                <br />
                <span className="soft">{p.method}</span>
              </>
            ),
          },
          { label: "Amount", right: true, cell: (p) => money(p.amount_minor, p.currency) },
          { label: "In dollars", right: true, cell: (p) => usd(p.base_minor) },
          {
            label: "Not used yet",
            right: true,
            cell: (p) =>
              p.kind === "advance" && p.used < p.amount_minor ? money(p.amount_minor - p.used, p.currency) : "",
          },
        ]}
      />
      <Pages path="/admin/payments" search={s} more={more} />
    </div>
  );
}
