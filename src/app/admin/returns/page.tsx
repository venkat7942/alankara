import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { day, Head, money, Section, Status, Table } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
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
export default async function Returns() {
  const actor = await staffPage(),
    d = await read(actor, async (tx) => ({
      returns: await views.returns(tx),
      refunds: await views.refunds(tx),
      supplier: await views.supplierReturns(tx),
    }));
  return (
    <div className="stack wide">
      <Head title="Returns and refunds" />
      <Section title="Customer returns">
        <Table
          rows={d.returns}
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
            { label: "Status", cell: (r) => <Status value={r.status} /> },
            { label: "Opened", cell: (r) => day(r.created_at) },
          ]}
        />
      </Section>
      <Section title="Refunds">
        <Table
          rows={d.refunds}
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
          rows={d.supplier}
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
            { label: "Status", cell: (r) => <Status value={r.status} /> },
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
