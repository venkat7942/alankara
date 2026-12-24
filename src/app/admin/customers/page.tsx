import Link from "next/link";
import { day, Find, Head, one, pageOf, Pages, Table, usd, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Customers" };
export default async function Customers({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    q = one(s, "q"),
    { rows, more } = await read(actor, (tx) => views.customers(tx, { search: q, page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Customers" />
      <Find value={q} label="Name or email" />
      <Table
        rows={rows}
        id={(c) => c.id}
        empty="Customers appear with their first Shopify order."
        columns={[
          {
            label: "Customer",
            cell: (c) =>
              c.email ? (
                <Link href={`/admin/orders?q=${encodeURIComponent(c.email)}`}>{c.name || c.email}</Link>
              ) : (
                c.name
              ),
          },
          { label: "Email", cell: (c) => c.email },
          { label: "Orders", right: true, cell: (c) => c.orders },
          { label: "Paid less refunds", right: true, cell: (c) => usd(c.spent) },
          { label: "Since", cell: (c) => day(c.created_at) },
        ]}
      />
      <Pages path="/admin/customers" search={s} more={more} />
    </div>
  );
}
