import Waiting from "@/components/Waiting";
import OrderTable from "@/components/OrderTable";
import Link from "next/link";
import { day, Find, Head, one, pageOf, Pages, Tabs, type Search } from "@/components/ui";
import { staffPage } from "@/client/session";
import KeepScroll from "@/components/KeepScroll";
import { orderList } from "./list";
export const metadata = { title: "Orders" };
export default async function Orders({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    first = one(s, "first"),
    { rows, more } = await orderList({ ...s, page: String(pageOf(s)) });
  return (
    <div className="stack">
      <KeepScroll />
      <Head title="Orders">
        <a className="btn plain" href="/api/v1/orders/picking-list" target="_blank" rel="noopener">
          Picking list PDF
        </a>
        <a className="btn plain" href={`/api/v1/orders/export${status === "to_ship" ? "?scope=to_ship" : ""}`}>
          Download CSV
        </a>
      </Head>
      <Waiting list="orders" s={s} />
      {(first || one(s, "day") || one(s, "problem")) && (
        <p role="status">
          <span className="strong">
            {one(s, "problem")
              ? "Only orders with a problem"
              : first
                ? `Only orders from ${day(first)} to ${day(one(s, "last"))}`
                : "Only orders from today"}
          </span>{" "}
          <Link href="/admin/orders">Show all</Link>
        </p>
      )}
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
      <Find
        value={q}
        label="Order, customer or tracking number"
        keep={{ status, needs: one(s, "needs"), first, last: one(s, "last") }}
      />
      <OrderTable rows={rows} from={s} empty="No orders here. Paid Shopify orders appear by themselves." />
      <Pages path="/admin/orders" search={s} more={more} />
    </div>
  );
}
