import { Head } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import CollectionForm from "../CollectionForm";
export const metadata = { title: "Add a collection" };
export default async function NewCollection() {
  await staffPage();
  const [{ products }, { pictures, owner_id }] = await Promise.all([api.get("/options"), api.get("/website")]);
  return (
    <div className="stack wide">
      <Head title="Add a collection" back={["/admin/collections", "Collections"]} />
      <CollectionForm
        products={products}
        pictures={pictures}
        owner={owner_id}
        first={{
          name: "",
          slug: "",
          image_path: "",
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
