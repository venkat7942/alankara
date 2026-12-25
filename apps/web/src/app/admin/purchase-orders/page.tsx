import Waiting from "@/components/Waiting";
import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import KeepScroll from "@/components/KeepScroll";
import Unfinished from "@/components/Unfinished";
import {
  day,
  Find,
  Head,
  money,
  one,
  pageOf,
  Pages,
  Status,
  Table,
  Tabs,
  type Column,
  type Search,
} from "@/components/ui";
import { columnsOf } from "@/client/columns";
import { opened } from "@/client/lists";
import { staffPage } from "@/client/session";
import { orderList } from "./list";
export const metadata = { title: "Purchase orders" };
const KIND: Record<string, string> = { direct: "Quick purchase", replacement: "Free replacement" };
export default async function Orders({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q");
  const { rows, more } = await orderList({ ...s, page: String(pageOf(s)) });
  const cells: Record<string, Column<Answer<"/purchase-orders">["rows"][number]>> = {
    number: {
      label: "Order",
      cell: (r) => (
        <>
          <Link href={opened(`/admin/purchase-orders/${r.id}`, s)}>{r.number}</Link>
          {r.kind !== "order" && (
            <>
              <br />
              <span className="soft">{KIND[r.kind]}</span>
            </>
          )}
        </>
      ),
    },
    supplier: { label: "Supplier", cell: (r) => r.supplier_name },
    status: { label: "Status", cell: (r) => <Status value={r.status} entity="purchase_order" /> },
    units: { label: "Units", right: true, cell: (r) => r.units },
    accepted: { label: "Accepted", right: true, cell: (r) => r.accepted },
    total: { label: "Total", right: true, cell: (r) => money(r.total_minor, r.currency) },
    expected: { label: "Ready by", cell: (r) => day(r.expected_ship_date) },
  };
  return (
    <div className="stack">
      <KeepScroll />
      <Head title="Purchase orders">
        <Link className="btn plain" href="/admin/purchase-orders/quick">
          Quick purchase
        </Link>
        <Link className="btn" href="/admin/purchase-orders/new">
          New purchase order
        </Link>
      </Head>
      <Unfinished kinds={["purchase_order", "quick_purchase"]} />
      <Waiting list="purchase_orders" s={s} />
      <Tabs
        path="/admin/purchase-orders"
        name="status"
        value={status}
        options={[
          ["", "All"],
          ["draft", "Drafts"],
          ["open", "In progress"],
          ["shipped", "Shipped"],
          ["received", "Received"],
          ["closed", "Finished"],
        ]}
      />
      <Find value={q} label="Order number or supplier" keep={{ status, needs: one(s, "needs") }} />
      <Table
        rows={rows}
        id={(r) => r.id}
        empty={
          status || q ? (
            <>
              No order fits. <Link href="/admin/purchase-orders">Show all orders</Link>
            </>
          ) : (
            <>
              Nothing bought yet. <Link href="/admin/purchase-orders/quick">Record something you already bought</Link>,
              or <Link href="/admin/purchase-orders/new">order from a supplier</Link>.
            </>
          )
        }
        columns={await columnsOf("purchase_order", cells)}
      />
      <Pages path="/admin/purchase-orders" search={s} more={more} />
    </div>
  );
}
