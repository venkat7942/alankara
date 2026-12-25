import type { Metadata } from "next";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import type { SiteProduct } from "@alankara/shared/dto/site";
import { origin, shop, site } from "@/client/site";
import { Cards } from "@/components/shop/Card";
import Data from "@/components/shop/Data";
import Kept from "@/components/shop/Kept";
import ProductView from "@/components/shop/ProductView";
type Props = { params: Promise<{ slug: string }> };
const load = cache(async (slug: string): Promise<SiteProduct> => {
  const p = await site("/site/products/:slug", slug);
  if ("moved_to" in p) permanentRedirect(p.moved_to);
  return p;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  return {
    title: p.meta_title,
    description: p.meta_description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: {
      title: p.meta_title,
      description: p.meta_description,
      images: p.images.slice(0, 1).map((i) => ({ url: i.large, alt: i.alt })),
    },
  };
}
const STOCK: Record<string, string> = { ok: "InStock", sold_out: "OutOfStock", coming_soon: "PreOrder" };
export default async function ProductPage({ params }: Props) {
  const [p, s, url] = await Promise.all([load((await params).slug), shop(), origin()]);
  return (
    <>
      <Data
        value={[
          {
            "@context": "https://schema.org",
            "@type": "Product",
            name: p.name,
            description: p.meta_description,
            image: p.images.map((i) => i.large),
            sku: p.variants[0]?.sku,
            ...(p.brand && { brand: { "@type": "Brand", name: p.brand } }),
            offers: p.variants
              .filter((v) => v.price_minor && STOCK[v.buy] && v.buy !== "coming_soon")
              .map((v) => ({
                "@type": "Offer",
                sku: v.sku,
                price: (v.price_minor! / 100).toFixed(2),
                priceCurrency: "USD",
                availability: `https://schema.org/${STOCK[v.buy]}`,
                itemCondition: "https://schema.org/NewCondition",
                url: `${url}/products/${p.slug}`,
              })),
          },
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { name: "Home", path: "" },
              ...p.crumbs.map((c) => ({ name: c.name, path: `/shop/${c.slug}` })),
              { name: p.name, path: `/products/${p.slug}` },
            ].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: url + c.path })),
          },
        ]}
      />
      <div className="s-in s-page">
        <nav aria-label="Breadcrumb" className="s-crumbs">
          <Link href="/">Home</Link>
          {p.crumbs.map((c) => (
            <Link key={c.slug} href={`/shop/${c.slug}`}>
              {c.name}
            </Link>
          ))}
        </nav>
        <ProductView key={p.id} p={p} pages={s.pages} />
      </div>
      {p.related.length > 0 && (
        <section className="s-in s-part">
          <h2>Goes well with it</h2>
          <Cards products={p.related} />
        </section>
      )}
      <Kept what="seen" without={p.id} title="You looked at" />
    </>
  );
}
