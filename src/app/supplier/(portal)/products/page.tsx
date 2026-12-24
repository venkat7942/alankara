import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { proposalFields } from "@/components/supplierFields";
import { Head, money, pageOf, Pages, Status, Table, Thumb, type Search } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { photoLinks } from "@/services/admin";
export const metadata = { title: "Your products" };
export default async function Products({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await supplierPage(),
    s = await searchParams,
    { rows, more } = await read(actor, (tx) => views.proposals(tx, { page: pageOf(s) })),
    urls = await photoLinks(rows.flatMap((r) => r.photo ?? []));
  return (
    <div className="stack">
      <Head title="Your products" />
      <p>Add a product, put photos on it, then send it to us.</p>
      <ActionForm
        path="/proposals"
        label="Add a product"
        submit="Save draft"
        go="/supplier/products/{id}"
        fields={proposalFields()}
      />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No products yet."
        columns={[
          { label: "", cell: (r) => <Thumb src={r.photo ? urls[r.photo] : undefined} /> },
          {
            label: "Product",
            cell: (r) => (
              <>
                <Link href={`/supplier/products/${r.id}`}>{r.name}</Link>
                <br />
                <span className="soft">{r.category}</span>
              </>
            ),
          },
          { label: "Status", cell: (r) => <Status value={r.status} /> },
          { label: "Your price", right: true, cell: (r) => money(r.unit_cost_minor, r.currency) },
          { label: "Minimum", right: true, cell: (r) => r.moq },
        ]}
      />
      <Pages path="/supplier/products" search={s} more={more} />
    </div>
  );
}
