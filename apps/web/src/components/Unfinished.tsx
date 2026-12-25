import Link from "next/link";
import { api } from "@/client/api";
import ActionForm from "./ActionForm";
import { time } from "./ui";

const FORMS: Record<string, [what: string, href: string]> = {
  supplier: ["Supplier", "/admin/suppliers/new"],
  purchase_order: ["Purchase order", "/admin/purchase-orders/new"],
  quick_purchase: ["Quick purchase", "/admin/purchase-orders/quick"],
  shipment: ["Shipment", "/admin/shipments/new"],
};
type Draft = Awaited<ReturnType<typeof load>>[number];
const load = () => api.get("/drafts");
/** Where a draft goes on. One that changes an existing record goes back to that record's form. */
export const draftHref = (d: Pick<Draft, "id" | "kind" | "data" | "step">) => {
  const record = (d.data as { form?: { record?: string } }).form?.record,
    base = record ? FORMS[d.kind]![1].replace("/new", `/${record}/edit`) : FORMS[d.kind]![1];
  return `${base}?draft=${d.id}`;
};
/** Forms you started and did not finish. The dashboard shows all kinds, with the products that are not public yet. */
export default async function Unfinished({
  kinds,
  title = "Not finished",
  products = [],
  empty,
}: {
  kinds?: string[];
  title?: string;
  products?: { id: string; name: string }[];
  empty?: string;
}) {
  const rows = (await load()).filter((d) => !kinds || kinds.includes(d.kind));
  if (!rows.length && !products.length && !empty) return null;
  return (
    <section className="box stack tight" aria-labelledby="unfinished">
      <h2 id="unfinished">{title}</h2>
      {!rows.length && !products.length && <p className="soft">{empty}</p>}
      <ul className="log">
        {rows.map((d) => (
          <li key={d.id} className="row between">
            <span>
              <Link href={draftHref(d)}>{d.title || FORMS[d.kind]![0]}</Link>
              <br />
              <span className="soft">
                {FORMS[d.kind]![0]}, saved {time(d.updated_at)}
              </span>
            </span>
            <ActionForm
              path={`/drafts/${d.id}`}
              method="DELETE"
              label="Throw away"
              tone="danger"
              confirm={{
                title: `Throw away ${d.title || "this draft"}?`,
                text: "What you typed and the files you added there are deleted.",
                keep: "Keep it",
              }}
            />
          </li>
        ))}
        {products.map((p) => (
          <li key={p.id} className="row between">
            <span>
              <Link href={`/admin/products/${p.id}`}>{p.name}</Link>
              <br />
              <span className="soft">Product, not on the website yet</span>
            </span>
            <Link className="btn plain" href={`/admin/products/${p.id}/edit`}>
              Continue
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
