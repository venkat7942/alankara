import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm, { type Field } from "@/components/ActionForm";
import { today } from "@/components/options";
import { shipmentHeader, shipmentLines } from "@/components/shipmentFields";
import { day, Facts, Head, money, Section, Status, Steps, Table, time } from "@/components/ui";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
const PATH = [
  "sent",
  "accepted",
  "in_procurement",
  "ready_to_ship",
  "shipped",
  "partially_received",
  "received",
  "closed",
];
export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  const actor = await supplierPage(),
    { id } = await params,
    d = await read(actor, async (tx) => {
      const p = await base.find(tx, "purchase_orders", { id });
      return (
        p && {
          p,
          lines: await base.list(tx, "po_lines", { purchase_order_id: id }, "description"),
          steps: await base.list(tx, "po_milestones", { purchase_order_id: id }, "created_at"),
          bills: (await views.bills(tx, { order: id })).rows,
          payments: (await views.payments(tx, { order: id })).rows,
          ready: await views.shippable(tx),
        }
      );
    });
  if (!d) notFound();
  const { p } = d,
    m = (n: number) => money(n, p.currency),
    note: Field[] = [{ name: "note", label: "Note (optional)", type: "textarea" }],
    path = `/purchase-orders/${id}/response`;
  return (
    <div className="stack wide">
      <Head title={p.number} back={["/supplier/purchase-orders", "Purchase orders"]} status={p.status}>
        <a className="btn plain" href={`/api/v1/purchase-orders/${id}/pdf`} target="_blank" rel="noopener">
          Open PDF
        </a>
      </Head>
      <Steps all={PATH} at={p.status} />
      <div className="row">
        {p.status === "sent" && (
          <>
            <ActionForm path={path} label="Accept order" body={{ status: "accepted" }} fields={note} />
            <ActionForm
              path={path}
              label="Reject"
              tone="danger"
              body={{ status: "rejected" }}
              fields={[{ name: "note", label: "Reason", type: "textarea", required: true }]}
            />
          </>
        )}
        {p.status === "accepted" && (
          <ActionForm path={path} label="Start buying or making" body={{ status: "in_procurement" }} />
        )}
        {p.status === "in_procurement" && (
          <ActionForm path={path} label="Ready to ship" body={{ status: "ready_to_ship" }} />
        )}
      </div>
      <Facts
        items={[
          ["Total", m(p.total_minor)],
          ["Advance agreed", `${p.advance_bp / 100}%, ${m(Math.round((p.total_minor * p.advance_bp) / 10000))}`],
          ["Ship by", day(p.expected_ship_date)],
          ["Payment terms", p.payment_terms],
          ["Notes", p.notes],
        ]}
      />
      <Section title="Products">
        <Table
          rows={d.lines}
          id={(l) => l.id}
          empty=""
          columns={[
            {
              label: "Product",
              cell: (l) => (
                <>
                  {l.description}
                  <br />
                  <span className="soft">{l.supplier_sku}</span>
                </>
              ),
            },
            { label: "Ordered", right: true, cell: (l) => l.quantity },
            { label: "Shipped", right: true, cell: (l) => l.shipped },
            { label: "Accepted", right: true, cell: (l) => l.accepted },
            { label: "Damaged or rejected", right: true, cell: (l) => l.damaged + l.rejected },
            { label: "Missing", right: true, cell: (l) => l.missing },
            { label: "Unit price", right: true, cell: (l) => m(l.unit_cost_minor) },
          ]}
        />
      </Section>
      <div className="cols">
        <div className="stack wide">
          {d.ready.length > 0 && ["ready_to_ship", "shipped", "partially_received"].includes(p.status) && (
            <Section title="Ship">
              <p>You can put several ready orders in one shipment, or send this one in parts.</p>
              <ActionForm
                path="/shipments"
                label="Create a shipment"
                submit="Create shipment"
                go="/supplier/shipments/{id}"
                fields={[...shipmentHeader(), shipmentLines(d.ready)]}
              />
            </Section>
          )}
          <Section title="Invoices">
            <Table
              rows={d.bills}
              id={(b) => b.id}
              empty="No invoice sent yet."
              columns={[
                {
                  label: "Invoice",
                  cell: (b) => <Link href={`/supplier/bills/${b.id}`}>{b.supplier_invoice_number}</Link>,
                },
                { label: "Status", cell: (b) => <Status value={b.status} /> },
                { label: "Total", right: true, cell: (b) => m(b.total_minor) },
              ]}
            />
            {!["sent", "rejected", "cancelled", "closed"].includes(p.status) && (
              <ActionForm
                path="/supplier-bills"
                label="Send an invoice"
                submit="Send invoice"
                go="/supplier/bills/{id}"
                body={{ purchase_order_id: id, due_date: null }}
                fields={[
                  { name: "supplier_invoice_number", label: "Your invoice number", required: true },
                  { name: "invoice_date", label: "Invoice date", type: "date", value: today(), required: true },
                  {
                    name: "other_charges_minor",
                    label: "Other charges",
                    type: "money",
                    value: 0,
                    help: "Charges that are not on the order are checked by hand.",
                  },
                  {
                    name: "lines",
                    label: "Billed units",
                    type: "rows",
                    columns: [
                      { name: "quantity", label: "Quantity", type: "number", min: 0 },
                      { name: "unit_cost_minor", label: "Unit price", type: "money", required: true },
                    ],
                    rows: d.lines.map((l) => ({
                      label: l.description,
                      fixed: { po_line_id: l.id },
                      values: { quantity: l.quantity - l.billed, unit_cost_minor: l.unit_cost_minor },
                    })),
                  },
                ]}
              />
            )}
          </Section>
          <Section title="Payments we made">
            <Table
              rows={d.payments}
              id={(x) => x.id}
              empty="None recorded yet."
              columns={[
                { label: "Paid on", cell: (x) => day(x.paid_on) },
                { label: "For", cell: (x) => (x.kind === "advance" ? "Advance" : "Invoice") },
                { label: "Bank reference", cell: (x) => x.reference },
                { label: "Amount", right: true, cell: (x) => m(x.amount_minor) },
              ]}
            />
          </Section>
        </div>
        <Section title="Progress">
          <ul className="log">
            {d.steps.map((x) => (
              <li key={x.id}>
                <span className="strong">
                  {x.percent}% {x.title}
                </span>
                {x.note && (
                  <>
                    <br />
                    {x.note}
                  </>
                )}
                <br />
                <span className="soft small">{time(x.created_at)}</span>
              </li>
            ))}
          </ul>
          {["accepted", "in_procurement"].includes(p.status) && (
            <ActionForm
              path={`/purchase-orders/${id}/milestones`}
              label="Add progress"
              fields={[
                { name: "title", label: "What was done", required: true, placeholder: "Carving finished" },
                { name: "percent", label: "How far along, %", type: "number", min: 0, max: 100, required: true },
                { name: "note", label: "Note", type: "textarea" },
              ]}
            />
          )}
        </Section>
      </div>
    </div>
  );
}
