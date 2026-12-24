import Link from "next/link";
import { day, Find, Head, one, pageOf, Pages, Table, usd, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Customers" };
export default async function Customers({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    q = one(s, "q"),
    { rows, more } = await api.get("/customers", { query: { search: q, page: pageOf(s) } });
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
