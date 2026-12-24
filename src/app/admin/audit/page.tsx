import { Find, Head, one, pageOf, Pages, Table, time, words, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Audit history" };
export default async function Audit({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    q = one(s, "q"),
    { rows, more } = await read(actor, (tx) => views.auditTrail(tx, { search: q, page: pageOf(s) }));
  return (
    <div className="stack">
      <Head title="Audit history" />
      <p>Every important change, who made it and when. Nobody can edit or delete these.</p>
      <Find value={q} label="Action, person or detail" />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="Nothing found, or your role cannot see the history."
        columns={[
          { label: "When", cell: (r) => time(r.created_at) },
          { label: "Who", cell: (r) => r.actor_label },
          { label: "What", cell: (r) => words(r.action) },
          {
            label: "Details",
            cell: (r) => (
              <span className="small pre">
                {Object.entries(r.details)
                  .filter(([, v]) => v !== null && v !== "" && typeof v !== "object")
                  .map(([k, v]) => `${words(k)}: ${v}`)
                  .join("\n")}
              </span>
            ),
          },
        ]}
      />
      <Pages path="/admin/audit" search={s} more={more} />
    </div>
  );
}
