import Waiting from "@/components/Waiting";
import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import ActionForm from "@/components/ActionForm";
import KeepScroll from "@/components/KeepScroll";
import Unfinished from "@/components/Unfinished";
import { day, Find, Head, one, pageOf, Pages, Status, Table, Tabs, type Column, type Search } from "@/components/ui";
import { columnsOf } from "@/client/columns";
import { opened } from "@/client/lists";
import { supplierList } from "./list";
import { staffPage } from "@/client/session";
export const metadata = { title: "Suppliers" };
export default async function Suppliers({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await supplierList({ ...s, page: String(pageOf(s)) });
  const cells: Record<string, Column<Answer<"/suppliers">["rows"][number]>> = {
    name: { label: "Business", cell: (r) => <Link href={opened(`/admin/suppliers/${r.id}`, s)}>{r.name}</Link> },
    place: { label: "Place", cell: (r) => (r.address as Record<string, string>).city },
    status: { label: "Status", cell: (r) => <Status value={r.status} entity="supplier" /> },
    contact: {
      label: "Contact",
      cell: (r) => (
        <>
          {r.contact_name}
          {r.contact_name && <br />}
          <span className="soft">{r.email || r.phone}</span>
        </>
      ),
    },
    orders: { label: "Orders", right: true, cell: (r) => r.orders },
    added: { label: "Added", cell: (r) => day(r.created_at) },
  };
  return (
    <div className="stack">
      <KeepScroll />
      <Head title="Suppliers">
        <Link className="btn" href="/admin/suppliers/new">
          Add a supplier
        </Link>
      </Head>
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
      <Unfinished kinds={["supplier"]} />
      <Waiting list="suppliers" s={s} />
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
      <Find value={q} label="Name or email" keep={{ status, needs: one(s, "needs") }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty={
          status || q ? (
            <>
              No supplier fits. <Link href="/admin/suppliers">Show all suppliers</Link>
            </>
          ) : (
            <>
              No suppliers yet. <Link href="/admin/suppliers/new">Add your first supplier</Link>
            </>
          )
        }
        columns={await columnsOf("supplier", cells)}
      />
      <Pages path="/admin/suppliers" search={s} more={more} />
    </div>
  );
}
