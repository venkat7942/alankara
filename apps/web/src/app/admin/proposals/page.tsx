import Waiting from "@/components/Waiting";
import Link from "next/link";
import { Find, Head, money, one, pageOf, Pages, Status, Table, Tabs, Thumb, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Supplier proposals" };
const SETS: Record<string, string[]> = {
  "": ["submitted", "negotiating"],
  approved: ["approved"],
  rejected: ["rejected", "withdrawn"],
};
export default async function Proposals({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await api.get("/proposals", {
    query: { status: SETS[status] ?? SETS[""], search: q, needs: one(s, "needs"), page: pageOf(s) },
  });
  return (
    <div className="stack">
      <Head title="Supplier proposals" />
      <Waiting list="proposals" s={s} />
      <Tabs
        path="/admin/proposals"
        name="status"
        value={status}
        options={[
          ["", "To review"],
          ["approved", "Approved"],
          ["rejected", "Rejected"],
        ]}
      />
      <Find value={q} label="Product or category" keep={{ status, needs: one(s, "needs") }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="Nothing here. Suppliers send products from their portal."
        columns={[
          { label: "", cell: (r) => <Thumb src={r.photo} /> },
          {
            label: "Product",
            cell: (r) => (
              <>
                <Link href={`/admin/proposals/${r.id}`}>{r.name}</Link>
                <br />
                <span className="soft">{r.category}</span>
              </>
            ),
          },
          { label: "Supplier", cell: (r) => r.supplier_name },
          { label: "Status", cell: (r) => <Status value={r.status} entity="proposal" /> },
          { label: "Cost", right: true, cell: (r) => money(r.unit_cost_minor, r.currency) },
          { label: "Minimum", right: true, cell: (r) => r.moq },
        ]}
      />
      <Pages path="/admin/proposals" search={s} more={more} />
    </div>
  );
}
