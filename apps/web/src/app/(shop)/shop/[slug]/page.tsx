import type { Metadata } from "next";
import { list, listMeta, queryOf } from "@/client/listing";
import { origin, shop } from "@/client/site";
import Data from "@/components/shop/Data";
import Listing from "@/components/shop/Listing";
import type { Search } from "@/components/ui";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Search> };
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params,
    c = (await shop()).categories.find((x) => x.slug === slug);
  return listMeta(`/shop/${slug}`, queryOf(await searchParams), c?.name ?? "Category", c?.description ?? "");
}
export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params,
    query = queryOf(await searchParams),
    [d, url] = await Promise.all([list(query, { category: slug }), origin()]);
  return (
    <>
      <Data
        value={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [{ name: "Home", slug: "" }, ...d.crumbs].map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.name,
            item: c.slug ? `${url}/shop/${c.slug}` : url,
          })),
        }}
      />
      <Listing path={`/shop/${slug}`} query={query} data={d} title={d.title} />
    </>
  );
}
