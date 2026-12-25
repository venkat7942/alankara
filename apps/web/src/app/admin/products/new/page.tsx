import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { one, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";

export const metadata = { title: "Add a product" };
export default async function NewProduct({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    categories = await api.get("/categories"),
    named = (id: string | null) => categories.find((c) => c.id === id)?.name;
  return (
    <div className="stack wide" style={{ maxWidth: "40rem" }}>
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/admin/products">Catalog</Link>
      </nav>
      <h1>Add a product</h1>
      <ActionForm
        open
        path="/products/drafts"
        label="What is it called?"
        submit="Start"
        go="/admin/products/{id}/edit?step=category"
        fields={[
          {
            name: "name",
            label: "Product name",
            required: true,
            value: one(s, "name"),
            placeholder: "Emerald Silk Saree",
            full: true,
          },
          {
            name: "category_id",
            label: "Category, if you know it already",
            type: "select",
            empty: "Choose in the next step",
            value: one(s, "category") || null,
            options: categories
              .filter((c) => c.active && c.parent_id)
              .map((c) => ({ value: c.id, label: `${named(c.parent_id)}: ${c.name}` })),
          },
        ]}
      />
      <p className="soft">
        This makes a draft. Customers see nothing until you approve and publish it, and you can stop and come back at
        any time.
      </p>
    </div>
  );
}
