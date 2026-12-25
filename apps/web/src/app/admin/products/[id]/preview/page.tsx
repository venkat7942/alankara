import Link from "next/link";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { shop } from "@/client/site";
import { Cards } from "@/components/shop/Card";
import Frame from "@/components/shop/Frame";
import ProductView from "@/components/shop/ProductView";
import Preview from "@/components/Preview";
export const metadata = { title: "Preview" };
export default async function ProductPreview({ params }: { params: Promise<{ id: string }> }) {
  await staffPage();
  const { id } = await params,
    [p, s] = await Promise.all([api.get("/products/:id/preview", { id }), shop()]);
  return (
    <div className="stack">
      <div className="row between">
        <h1>Preview of {p.name}</h1>
        <div className="row">
          <Link className="btn plain" href={`/admin/products/${id}`}>
            Back to the product
          </Link>
          <Link className="btn" href={`/admin/products/${id}/edit?step=review`}>
            Edit
          </Link>
        </div>
      </div>
      <p className="soft">This is your draft. Only you can see it here.</p>
      <Preview>
        <Frame shop={s}>
          <div className="s-in s-page">
            <ProductView p={p} pages={s.pages} preview />
          </div>
          {p.related.length > 0 && (
            <section className="s-in s-part">
              <h2>Goes well with it</h2>
              <Cards products={p.related} />
            </section>
          )}
        </Frame>
      </Preview>
    </div>
  );
}
