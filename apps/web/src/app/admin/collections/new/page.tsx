import { Head } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import CollectionForm from "../CollectionForm";
export const metadata = { title: "Add a collection" };
export default async function NewCollection() {
  await staffPage();
  const { products } = await api.get("/options");
  return (
    <div className="stack wide">
      <Head title="Add a collection" back={["/admin/collections", "Collections"]} />
      <CollectionForm
        products={products}
        first={{
          name: "",
          slug: "",
          description: "",
          kind: "manual",
          rule: {},
          visible_from: null,
          visible_to: null,
          show_on_site: true,
          featured: false,
          product_ids: [],
        }}
      />
    </div>
  );
}
