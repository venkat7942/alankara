import Link from "next/link";
import { Find, Head, money, one, pageOf, Pages, Status, Table, Tabs, Thumb, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { photoLinks } from "@/services/admin";
export const metadata = { title: "Product proposals" };
const SETS: Record<string, string[]> = {
  "": ["submitted", "negotiating"],
  approved: ["approved"],
  rejected: ["rejected", "withdrawn"],
};
export default async function Proposals({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await read(actor, (tx) =>
      views.proposals(tx, { status: SETS[status] ?? SETS[""], search: q, page: pageOf(s) }),
    ),
    urls = await photoLinks(rows.flatMap((r) => r.photo ?? []));
  return (
    <div className="stack">
      <Head title="Product proposals" />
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
      <Find value={q} label="Product or category" keep={{ status }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="Nothing here. Suppliers send products from their portal."
        columns={[
          { label: "", cell: (r) => <Thumb src={r.photo ? urls[r.photo] : undefined} /> },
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
          { label: "Status", cell: (r) => <Status value={r.status} /> },
          { label: "Cost", right: true, cell: (r) => money(r.unit_cost_minor, r.currency) },
          { label: "Minimum", right: true, cell: (r) => r.moq },
        ]}
      />
      <Pages path="/admin/proposals" search={s} more={more} />
    </div>
  );
}
