import OrderTable from "@/components/OrderTable";
import { Find, Head, one, pageOf, Pages, Tabs, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Orders" };
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  to_ship: ["payment_confirmed", "picking", "packing", "ready_to_ship"],
  picking: ["picking"],
  payment: ["received", "payment_pending"],
  shipped: ["shipped"],
  delivered: ["delivered", "closed"],
  cancelled: ["cancelled"],
};
export default async function Orders({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    { rows, more } = await api.get("/orders", {
      query: { status: SETS[status], search: q, page: pageOf(s), problem: one(s, "problem"), day: one(s, "day") },
    });
  return (
    <div className="stack">
      <Head title="Orders">
        <a className="btn plain" href="/api/v1/orders/picking-list" target="_blank" rel="noopener">
          Picking list PDF
        </a>
        <a className="btn plain" href={`/api/v1/orders/export${status === "to_ship" ? "?scope=to_ship" : ""}`}>
          Download CSV
        </a>
      </Head>
      <Tabs
        path="/admin/orders"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["to_ship", "To fulfill"],
          ["picking", "Picking"],
          ["payment", "Waiting for payment"],
          ["shipped", "Shipped"],
          ["delivered", "Delivered"],
          ["cancelled", "Cancelled"],
        ]}
      />
      <Find value={q} label="Order, customer or tracking number" keep={{ status }} />
      <OrderTable rows={rows} empty="No orders here. Paid Shopify orders appear by themselves." />
      <Pages path="/admin/orders" search={s} more={more} />
    </div>
  );
}
