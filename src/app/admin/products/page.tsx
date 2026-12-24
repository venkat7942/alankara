import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { productFields } from "@/components/productFields";
import { Find, Head, one, pageOf, Pages, Status, Table, Tabs, Thumb, usd, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { photoLinks } from "@/services/admin";
export const metadata = { title: "Products" };
export default async function Products({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    { rows, more } = await read(actor, (tx) =>
      views.products(tx, { status: status ? [status] : ["draft", "active"], search: q, page: pageOf(s) }),
    ),
    urls = await photoLinks(rows.flatMap((r) => r.photo ?? []));
  return (
    <div className="stack">
      <Head title="Products" />
      <ActionForm
        path="/products"
        label="Add a product yourself"
        submit="Save product"
        go="/admin/products/{id}"
        fields={productFields()}
      />
      <Tabs
        path="/admin/products"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["draft", "Drafts"],
          ["active", "Active"],
          ["archived", "Archived"],
        ]}
      />
      <Find value={q} label="Name, SKU or barcode" keep={{ status }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty="No products here. Approve a supplier proposal to add one."
        columns={[
          { label: "", cell: (r) => <Thumb src={r.photo ? urls[r.photo] : undefined} /> },
          {
            label: "Product",
            cell: (r) => (
              <>
                <Link href={`/admin/products/${r.id}`}>{r.name}</Link>
                <br />
                <span className="soft">{r.skus}</span>
              </>
            ),
          },
          {
            label: "Status",
            cell: (r) => (
              <>
                <Status value={r.status} /> {r.published && <span className="pill">In Shopify</span>}
              </>
            ),
          },
          { label: "On hand", right: true, cell: (r) => r.on_hand },
          { label: "Free", right: true, cell: (r) => <span className={r.low ? "error" : ""}>{r.available}</span> },
          {
            label: "Price",
            right: true,
            cell: (r) => (r.unpriced ? <span className="error">Not set</span> : usd(r.price_minor)),
          },
        ]}
      />
      <Pages path="/admin/products" search={s} more={more} />
    </div>
  );
}
