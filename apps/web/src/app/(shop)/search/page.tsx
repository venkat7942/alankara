import type { Metadata } from "next";
import { list, queryOf } from "@/client/listing";
import Listing from "@/components/shop/Listing";
import { one, type Search } from "@/components/ui";
export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };
export default async function SearchPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams,
    q = one(s, "q").trim(),
    query = queryOf(s);
  return (
    <>
      <div className="s-in">
        <form action="/search" role="search" className="s-big">
          <input
            type="search"
            name="q"
            defaultValue={q}
            key={q}
            aria-label="Search products"
            placeholder="Silk saree, jhumkas, brass lamp"
          />
          <button className="btn">Search</button>
        </form>
      </div>
      <Listing path="/search" query={query} data={await list(query)} title={q ? `“${q}”` : "Everything"} />
    </>
  );
}
