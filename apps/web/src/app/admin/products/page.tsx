import Waiting from "@/components/Waiting";
import Link from "next/link";
import { arrange, BUILT_IN } from "@alankara/shared/utilities/layouts";
import KeepScroll from "@/components/KeepScroll";
import { Head, one, pageOf, Pages, Status, Table, Thumb, usd, type Search, type Column } from "@/components/ui";
import { api } from "@/client/api";
import { listOf, opened } from "@/client/lists";
import { staffPage } from "@/client/session";
import type { Answer } from "@alankara/shared/dto/answers";
import { productList } from "./list";
export const metadata = { title: "Catalog" };
type Row = Answer<"/products">["rows"][number];
/** What customers see of it, in one word. */
export const Website = ({ p }: { p: Pick<Row, "web_status" | "site_mode" | "edited" | "status"> }) =>
  p.status === "archived" ? (
    <Status value="archived" />
  ) : (
    <>
      <Status
        entity="product"
        value={p.web_status === "published" && p.site_mode === "coming_soon" ? "coming_soon" : p.web_status}
      />
      {p.web_status === "published" && p.edited && (
        <>
          {" "}
          <span className="pill wait">Unpublished changes</span>
        </>
      )}
    </>
  );
export default async function Products({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    [{ rows, more }, categories, config] = await Promise.all([
      productList({ ...s, page: String(pageOf(s)) }),
      api.get("/categories"),
      api.get("/config/:entity", { entity: "product" }),
    ]);
  const cells: Record<string, Column<Row>> = {
    photo: { label: "Photo", cell: (r) => <Thumb src={r.photo} /> },
    name: {
      label: "Product",
      cell: (r) => (
        <>
          <Link href={opened(`/admin/products/${r.id}`, s)}>{r.name}</Link>
          <br />
          <span className="soft">{r.skus ?? "No options yet"}</span>
        </>
      ),
    },
    category: { label: "Category", cell: (r) => r.category || "None" },
    website: { label: "Website", cell: (r) => <Website p={r} /> },
    on_hand: { label: "On hand", right: true, cell: (r) => r.on_hand },
    available: {
      label: "Free",
      right: true,
      cell: (r) => (
        <>
          {r.available}{" "}
          {r.skus && r.available <= 0 ? (
            <span className="pill stop">Out</span>
          ) : (
            r.low && r.skus && <span className="pill wait">Low</span>
          )}
        </>
      ),
    },
    price: { label: "Price", right: true, cell: (r) => (r.price_minor ? usd(r.price_minor) : "Not set") },
    compliance: { label: "Import check", cell: (r) => <Status value={r.compliance_status} /> },
  };
  const columns = arrange(BUILT_IN.product.list, config.layouts.find((l) => l.kind === "list")?.config.items)
    .filter((c) => !c.hidden)
    .map((c) => cells[c.key]!);
  const filtered = Boolean(
    one(s, "q") || one(s, "category") || one(s, "website") || one(s, "stock") || one(s, "status"),
  );
  const select = (name: string, label: string, options: [string, string][]) => (
    <label className="field">
      {label}
      <select name={name} defaultValue={one(s, name)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="stack">
      <KeepScroll />
      <Head title="Catalog">
        <Link className="btn" href="/admin/products/new">
          Add a product
        </Link>
      </Head>
      <Waiting list="products" s={s} />
      <form className="fields" role="search" key={listOf(s)}>
        <label className="field">
          Search
          <input type="search" name="q" defaultValue={one(s, "q")} placeholder="Name, SKU or barcode" />
        </label>
        {select("category", "Category", [
          ["", "All"],
          ...categories.map((c): [string, string] => [c.id, `${c.parent_id ? "\u00a0\u00a0" : ""}${c.name}`]),
        ])}
        {select("website", "Website", [
          ["", "All"],
          ["draft", "Drafts"],
          ["published", "Published"],
          ["changed", "With unpublished changes"],
          ["coming_soon", "Coming Soon"],
          ["unpublished", "Taken off"],
        ])}
        {select("stock", "Stock", [
          ["", "All"],
          ["low", "Low"],
          ["out", "Sold out"],
        ])}
        {select("status", "Record", [
          ["", "In use"],
          ["archived", "Archived"],
        ])}
        {select("sort", "Order", [
          ["", "Newest first"],
          ["edited", "Last changed"],
          ["name", "Name"],
          ["stock", "Least stock"],
          ["price", "Lowest price"],
        ])}
        <div className="row" style={{ alignSelf: "end" }}>
          <button className="btn plain">Show</button>
          {filtered && <Link href="/admin/products">Clear filters</Link>}
        </div>
      </form>
      <Table
        rows={rows}
        id={(r) => r.id}
        empty={
          filtered ? (
            <>
              No product fits these filters. <Link href="/admin/products">Show all products</Link>
            </>
          ) : (
            <>
              No products yet. <Link href="/admin/products/new">Add your first product</Link>
            </>
          )
        }
        columns={columns}
      />
      <Pages path="/admin/products" search={s} more={more} />
    </div>
  );
}
