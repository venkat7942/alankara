import { day, Head, money, pageOf, Pages, Table, type Search } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Payments" };
export default async function Payments({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await supplierPage(),
    s = await searchParams,
    { rows, more } = await read(actor, (tx) => views.payments(tx, { page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Payments" />
      <p>Payments we have sent you, as we recorded them.</p>
      <Table
        rows={rows}
        id={(p) => p.id}
        empty="No payments yet."
        columns={[
          { label: "Paid on", cell: (p) => day(p.paid_on) },
          { label: "For", cell: (p) => `${p.kind === "advance" ? "Advance on" : "Invoice on"} ${p.order_number}` },
          { label: "How", cell: (p) => p.method },
          { label: "Bank reference", cell: (p) => p.reference },
          { label: "Amount", right: true, cell: (p) => money(p.amount_minor, p.currency) },
        ]}
      />
      <Pages path="/supplier/payments" search={s} more={more} />
    </div>
  );
}
