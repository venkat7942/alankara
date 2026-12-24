import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { buyableSuppliers, variants } from "@/components/options";
import { day, Head, pageOf, Pages, Section, Status, Table, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "Sourcing" };
export default async function Sourcing({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    [products, suppliers] = await Promise.all([variants(actor), buyableSuppliers(actor)]);
  const { list, requisitions } = await read(actor, async (tx) => ({
    list: await views.requests(tx, { page: pageOf(s) }),
    requisitions: await views.requisitions(tx),
  }));
  return (
    <div className="stack wide">
      <Head title="Sourcing" />
      <Section title="Requests for quotes">
        <ActionForm
          path="/sourcing-requests"
          label="Ask suppliers for quotes"
          submit="Send request"
          go="/admin/sourcing/{id}"
          fields={[
            { name: "title", label: "What do you need?", required: true },
            {
              name: "variant_id",
              label: "Existing product (optional)",
              type: "select",
              options: products,
              empty: "New product",
            },
            { name: "quantity", label: "Quantity", type: "number", min: 1, required: true },
            { name: "needed_by", label: "Needed by", type: "date" },
            { name: "description", label: "Details", type: "textarea" },
            { name: "supplier_ids", label: "Suppliers", type: "checks", options: suppliers },
          ]}
        />
        <Table
          rows={list.rows}
          id={(r) => r.id}
          empty="No requests yet."
          columns={[
            {
              label: "Request",
              cell: (r) => (
                <>
                  <Link href={`/admin/sourcing/${r.id}`}>{r.title}</Link>
                  <br />
                  <span className="soft">{r.number}</span>
                </>
              ),
            },
            { label: "Status", cell: (r) => <Status value={r.status} /> },
            { label: "Quantity", right: true, cell: (r) => r.quantity },
            { label: "Quotes", right: true, cell: (r) => `${r.quotes} of ${r.invited}` },
            { label: "Needed by", cell: (r) => day(r.needed_by) },
          ]}
        />
        <Pages path="/admin/sourcing" search={s} more={list.more} />
      </Section>
      <Section title="Purchase requisitions">
        <ActionForm
          path="/requisitions"
          label="Ask for stock to be bought"
          submit="Submit requisition"
          fields={[
            { name: "variant_id", label: "Product", type: "select", options: products, required: true },
            { name: "quantity", label: "Quantity", type: "number", min: 1, required: true },
            { name: "reason", label: "Reason", type: "textarea" },
          ]}
        />
        <Table
          rows={requisitions}
          id={(r) => r.id}
          empty="No requisitions yet."
          columns={[
            {
              label: "Requisition",
              cell: (r) => (
                <>
                  {r.number}
                  <br />
                  <span className="soft">{r.reason}</span>
                </>
              ),
            },
            { label: "Product", cell: (r) => `${r.sku}, ${r.name}` },
            { label: "Quantity", right: true, cell: (r) => r.quantity },
            { label: "Status", cell: (r) => <Status value={r.status} /> },
            {
              label: "",
              cell: (r) =>
                r.status === "submitted" ? (
                  <div className="row">
                    <ActionForm path={`/requisitions/${r.id}/decision`} label="Approve" body={{ approve: true }} />
                    <ActionForm
                      path={`/requisitions/${r.id}/decision`}
                      label="Reject"
                      tone="danger"
                      body={{ approve: false }}
                      confirm={{
                        title: `Reject requisition ${r.number}?`,
                        text: "This cannot be undone.",
                        action: "Reject requisition",
                        keep: "Keep requisition",
                      }}
                    />
                  </div>
                ) : r.status === "approved" ? (
                  <Link className="btn plain" href={`/admin/purchase-orders/new?requisition=${r.id}`}>
                    Make purchase order
                  </Link>
                ) : (
                  r.purchase_order_id && <Link href={`/admin/purchase-orders/${r.purchase_order_id}`}>Open order</Link>
                ),
            },
          ]}
        />
      </Section>
    </div>
  );
}
