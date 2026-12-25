import type { Metadata } from "next";
import { list, listMeta, queryOf } from "@/client/listing";
import Listing from "@/components/shop/Listing";
import type { Search } from "@/components/ui";
type Props = { searchParams: Promise<Search> };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return listMeta("/shop", queryOf(await searchParams), "Everything", "");
}
export default async function AllProducts({ searchParams }: Props) {
  const query = queryOf(await searchParams);
  return <Listing path="/shop" query={query} data={await list(query)} title="Everything" />;
}
