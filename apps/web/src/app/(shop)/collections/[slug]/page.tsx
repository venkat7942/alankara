import type { Metadata } from "next";
import { list, listMeta, queryOf } from "@/client/listing";
import { shop } from "@/client/site";
import Listing from "@/components/shop/Listing";
import type { Search } from "@/components/ui";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Search> };
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params,
    c = (await shop()).collections.find((x) => x.slug === slug);
  return listMeta(`/collections/${slug}`, queryOf(await searchParams), c?.name ?? "Collection", c?.description ?? "");
}
export default async function CollectionPage({ params, searchParams }: Props) {
  const { slug } = await params,
    query = queryOf(await searchParams),
    d = await list(query, { collection: slug });
  return <Listing path={`/collections/${slug}`} query={query} data={d} title={d.title} />;
}
