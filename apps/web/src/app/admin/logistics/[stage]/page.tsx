import { notFound } from "next/navigation";
import OrderTable from "@/components/OrderTable";
import { Find, Head, one, pageOf, Pages, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Logistics" };
const STAGES: Record<string, { title: string; help: string; empty: string; status: string[] }> = {
  book: {
    title: "Book",
    help: "Paid orders to pick and pack. Open one to pack its parcel and buy or add the label.",
    empty: "Nothing to pack. Paid orders appear here by themselves.",
    status: ["payment_confirmed", "picking", "packing"],
  },
  dispatch: {
    title: "Dispatch",
    help: "Packed parcels that wait for the carrier. Open an order to mark its parcel as shipped.",
    empty: "No parcel is waiting for the carrier.",
    status: ["ready_to_ship"],
  },
  track: {
    title: "Track",
    help: "On the way to the customer. The tracking number is in the list.",
    empty: "Nothing is on the way.",
    status: ["shipped"],
  },
  delivered: {
    title: "Delivered",
    help: "Parcels that arrived, newest order first.",
    empty: "Nothing is delivered yet.",
    status: ["delivered", "closed"],
  },
};
export default async function Stage({
  params,
  searchParams,
}: {
  params: Promise<{ stage: string }>;
  searchParams: Promise<Search>;
}) {
  await staffPage();
  const [{ stage }, s] = await Promise.all([params, searchParams]),
    at = Object.hasOwn(STAGES, stage) ? STAGES[stage]! : notFound(),
    q = one(s, "q"),
    { rows, more } = await api.get("/orders", { query: { status: at.status, search: q, page: pageOf(s) } });
  return (
    <div className="stack">
      <Head title={at.title}>
        {stage === "book" && (
          <a className="btn plain" href="/api/v1/orders/picking-list" target="_blank" rel="noopener">
            Picking list PDF
          </a>
        )}
      </Head>
      <p>{at.help}</p>
      <Find value={q} label="Order, customer or tracking number" />
      <OrderTable rows={rows} empty={at.empty} />
      <Pages path={`/admin/logistics/${stage}`} search={s} more={more} />
    </div>
  );
}
