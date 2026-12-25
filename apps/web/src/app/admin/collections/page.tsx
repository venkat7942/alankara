import Link from "next/link";
import Arrange from "@/components/Arrange";
import { Head } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Collections" };
export default async function Collections() {
  await staffPage();
  const rows = await api.get("/collections");
  return (
    <div className="stack">
      <Head title="Collections">
        <Link className="btn" href="/admin/collections/new">
          Add a collection
        </Link>
      </Head>
      <Arrange
        label="Collections"
        path="/collections/order"
        entries={rows.map((c) => ({
          id: c.id,
          name: c.name,
          label: (
            <>
              <Link href={`/admin/collections/${c.id}`}>{c.name}</Link>{" "}
              <span className="soft">
                {c.kind === "rule" ? "Fills itself" : `${c.products} ${c.products === 1 ? "product" : "products"}`}
              </span>{" "}
              {!c.show_on_site && <span className="pill">Not on the website</span>}
            </>
          ),
        }))}
      />
    </div>
  );
}
