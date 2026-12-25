import { Head } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import CollectionForm, { type Collection } from "../CollectionForm";
export const metadata = { title: "Collection" };
export default async function EditCollection({ params }: { params: Promise<{ id: string }> }) {
  await staffPage();
  const { id } = await params,
    [c, { products }] = await Promise.all([api.get("/collections/:id", { id }), api.get("/options")]);
  return (
    <div className="stack wide">
      <Head title={c.name} back={["/admin/collections", "Collections"]}>
        {c.show_on_site && (
          <a className="btn plain" href={`/collections/${c.slug}`} target="_blank" rel="noopener">
            View on website
          </a>
        )}
      </Head>
      <CollectionForm id={id} products={products} first={c as unknown as Collection} />
    </div>
  );
}
