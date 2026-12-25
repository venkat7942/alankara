import type { Metadata } from "next";
import Link from "next/link";
import { shop } from "@/client/site";
export const metadata: Metadata = { title: "Collections", alternates: { canonical: "/collections" } };
export default async function CollectionsPage() {
  const rows = (await shop()).collections.filter((c) => c.products > 0);
  return (
    <div className="s-in s-page">
      <h1>Collections</h1>
      {!rows.length && (
        <p>
          No collections yet. <Link href="/shop">See everything</Link>
        </p>
      )}
      <ul className="arrange-plain">
        {rows.map((c) => (
          <li key={c.id}>
            <h2>
              <Link href={`/collections/${c.slug}`}>{c.name}</Link>
            </h2>
            <p className="soft">{c.description || `${c.products} ${c.products === 1 ? "product" : "products"}`}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
