import Link from "next/link";
import { day, Head, pageOf, Pages, Status, Table, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export const metadata = { title: "Requests for quotes" };
export default async function Requests({ searchParams }: { searchParams: Promise<Search> }) {
  await supplierPage();
  const s = await searchParams,
    { rows, more } = await api.get("/supplier/requests", { query: { page: pageOf(s) } });
  return (
    <div className="stack">
      <Head title="Requests for quotes" />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No requests right now."
        columns={[
          {
            label: "Request",
            cell: (r) => (
              <>
                <Link href={`/supplier/requests/${r.id}`}>{r.title}</Link>
                <br />
                <span className="soft">{r.number}</span>
              </>
            ),
          },
          { label: "Quantity", right: true, cell: (r) => r.quantity },
          { label: "Needed by", cell: (r) => day(r.needed_by) },
          { label: "Status", cell: (r) => <Status value={r.status} /> },
          { label: "Your quote", cell: (r) => (r.quotes ? "Sent" : "Not sent") },
        ]}
      />
      <Pages path="/supplier/requests" search={s} more={more} />
    </div>
  );
}
