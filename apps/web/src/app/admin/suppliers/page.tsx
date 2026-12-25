import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { day, Find, Head, one, pageOf, Pages, Status, Table, Tabs, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Suppliers" };
export default async function Suppliers({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await api.get("/suppliers", { query: { status, search: q, page: pageOf(s) } });
  return (
    <div className="stack">
      <Head title="Suppliers" />
      <ActionForm
        path="/suppliers/invitations"
        label="Invite a supplier"
        submit="Send invitation"
        done="Invitation made. The email is sent when email is connected. You can also send this link yourself:"
        show="invitation_link"
        fields={[
          { name: "name", label: "Business name", required: true },
          { name: "contact_name", label: "Contact person" },
          { name: "email", label: "Email", type: "email", required: true },
        ]}
      />
      <Tabs
        path="/admin/suppliers"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["under_review", "To review"],
          ["active", "Active"],
          ["approved", "Approved"],
          ["invited", "Invited"],
          ["suspended", "Suspended"],
        ]}
      />
      <Find value={q} label="Name or email" />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No suppliers here. Invite the first one."
        columns={[
          { label: "Supplier", cell: (r) => <Link href={`/admin/suppliers/${r.id}`}>{r.name}</Link> },
          { label: "Status", cell: (r) => <Status value={r.status} entity="supplier" /> },
          {
            label: "Contact",
            cell: (r) => (
              <>
                {r.contact_name}
                <br />
                <span className="soft">{r.email}</span>
              </>
            ),
          },
          { label: "Orders", right: true, cell: (r) => r.orders },
          { label: "Added", cell: (r) => day(r.created_at) },
        ]}
      />
      <Pages path="/admin/suppliers" search={s} more={more} />
    </div>
  );
}
