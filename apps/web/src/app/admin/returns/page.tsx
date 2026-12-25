import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { day, Head, money, one, Section, Status, Table, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Returns and refunds" };
const NEXT: Record<string, [string, string][]> = {
  requested: [
    ["approved", "Approve"],
    ["cancelled", "Cancel"],
  ],
  approved: [
    ["sent_back", "Sent back"],
    ["disposed", "Thrown away"],
  ],
  sent_back: [["closed", "Close"]],
  disposed: [["closed", "Close"]],
};
/** Returns that still need something. */
const OPEN = ["requested", "approved", "received", "inspected"];
export default async function Returns({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const open = one(await searchParams, "open") === "1";
  const [returns, refunds, toSuppliers] = await Promise.all([
    api.get("/returns"),
    api.get("/refunds"),
    api.get("/supplier-returns"),
  ]);
  return (
    <div className="stack wide">
      <Head title="Returns and refunds" />
      <Section title={open ? "Open customer returns" : "Customer returns"}>
        {open && <Link href="/admin/returns">Show all returns</Link>}
        <Table
          rows={open ? returns.filter((r) => OPEN.includes(r.status)) : returns}
          id={(r) => r.id}
          empty="No customer returns. Open one from its order."
          columns={[
            { label: "Return", cell: (r) => <Link href={`/admin/orders/${r.order_id}`}>{r.number}</Link> },
            { label: "Order", cell: (r) => r.order_number },
            {
              label: "What",
              cell: (r) => (
                <>
                  {r.lines?.map((l) => `${l.quantity} x ${l.title}`).join(", ")}
                  <br />
                  <span className="soft">{r.reason}</span>
                </>
              ),
            },
            { label: "Status", cell: (r) => <Status value={r.status} entity="customer_return" /> },
            { label: "Opened", cell: (r) => day(r.created_at) },
          ]}
        />
      </Section>
      <Section title="Refunds">
        <Table
          rows={refunds}
          id={(r) => r.id}
          empty="No refunds."
          columns={[
            { label: "Refund", cell: (r) => <Link href={`/admin/orders/${r.order_id}`}>{r.number}</Link> },
            { label: "Order", cell: (r) => r.order_number },
            { label: "Amount", right: true, cell: (r) => money(r.amount_minor, r.currency) },
            {
              label: "Status",
              cell: (r) => (
                <>
                  <Status value={r.status} />
                  <br />
                  <span className="error">{r.error}</span>
                </>
              ),
            },
            { label: "Asked", cell: (r) => day(r.created_at) },
          ]}
        />
      </Section>
      <Section title="Returns to suppliers">
        <Table
          rows={toSuppliers}
          id={(r) => r.id}
          empty="None. Start one from a purchase order with damaged or rejected units."
          columns={[
            {
              label: "Return",
              cell: (r) => (
                <>
                  <Link href={`/admin/purchase-orders/${r.purchase_order_id}`}>{r.number}</Link>
                  <br />
                  <span className="soft">{r.order_number}</span>
                </>
              ),
            },
            { label: "Supplier", cell: (r) => r.supplier_name },
            {
              label: "What",
              cell: (r) => (
                <>
                  {r.lines?.map((l) => `${l.quantity} x ${l.description}`).join(", ")}
                  <br />
                  <span className="soft">{r.reason}</span>
                </>
              ),
            },
            { label: "Status", cell: (r) => <Status value={r.status} entity="supplier_return" /> },
            {
              label: "",
              cell: (r) => (
                <div className="row">
                  {(NEXT[r.status] ?? []).map(([status, label]) => (
                    <ActionForm
                      key={status}
                      path={`/supplier-returns/${r.id}/status`}
                      label={label}
                      tone="plain"
                      body={{ status }}
                      confirm={
                        ["cancelled", "disposed"].includes(status)
                          ? {
                              title:
                                status === "cancelled"
                                  ? `Cancel return ${r.number}?`
                                  : `Record ${r.number} as thrown away?`,
                              text: "This cannot be undone.",
                              action: status === "cancelled" ? "Cancel return" : "Thrown away",
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              ),
            },
          ]}
        />
      </Section>
    </div>
  );
}
