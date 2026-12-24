import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm, { type Field } from "@/components/ActionForm";
import { buyableSuppliers, currencies, today, variants, warehouses } from "@/components/options";
import { purchaseOrderFields } from "@/components/purchaseOrderFields";
import { day, Facts, Head, money, Section, Status, Steps, Table, time, Trail, usd } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
const PATH = [
  "draft",
  "approved",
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
  const actor = await staffPage(),
    { id } = await params;
  const d = await read(actor, async (tx) => {
    const p = await base.find(tx, "purchase_orders", { id });
    return (
      p && {
        p,
        supplier: await base.find(tx, "suppliers", { id: p.supplier_id }),
        lines: await base.list(tx, "po_lines", { purchase_order_id: id }, "description"),
        milestones: await base.list(tx, "po_milestones", { purchase_order_id: id }, "created_at"),
        bills: (await views.bills(tx, { order: id })).rows,
        payments: (await views.payments(tx, { order: id })).rows,
        shipped: await views.shipmentsOfOrder(tx, id),
        history: await base.list(tx, "status_history", { entity_type: "purchase_order", entity_id: id }, "id", true),
      }
    );
  });
  if (!d) notFound();
  const { p } = d,
    m = (n: number) => money(n, p.currency),
    note: Field[] = [{ name: "note", label: "Note (optional)", type: "textarea" }],
    paid = d.payments.filter((x) => x.kind === "advance").reduce((n, x) => n + x.amount_minor, 0),
    wanted = Math.round((p.total_minor * p.advance_bp) / 10000);
  const step = (status: string, label: string, tone?: "danger" | "plain") => (
    <ActionForm
      key={status}
      path={`/purchase-orders/${id}/status`}
      label={label}
      body={{ status }}
      tone={tone}
      fields={note}
      confirm={
        status === "cancelled"
          ? {
              title: `Cancel order ${p.number}?`,
              text: "A cancelled purchase order cannot be opened again.",
              action: "Cancel order",
              keep: "Keep order",
            }
          : undefined
      }
    />
  );
  const live = !["draft", "approved", "sent", "rejected", "cancelled", "closed"].includes(p.status);
  const edit =
    p.status === "draft"
      ? purchaseOrderFields(
          {
            suppliers: await buyableSuppliers(actor),
            warehouses: await warehouses(actor),
            currencies: await currencies(actor),
            products: await variants(actor),
          },
          p,
          d.lines,
        )
      : null;
  return (
    <div className="stack wide">
      <Head title={p.number} back={["/admin/purchase-orders", "Purchase orders"]} status={p.status}>
        <a className="btn plain" href={`/api/v1/purchase-orders/${id}/pdf`} target="_blank" rel="noopener">
          Open PDF
        </a>
      </Head>
      <Steps all={PATH} at={p.status} />
      <div className="row">
        {p.status === "draft" && (
          <>
            <ActionForm path={`/purchase-orders/${id}/status`} label="Approve order" body={{ status: "approved" }} />
            {step("cancelled", "Cancel order", "danger")}
          </>
        )}
        {p.status === "approved" && (
          <>
            <ActionForm
              path={`/purchase-orders/${id}/status`}
              label="Send to supplier"
              body={{ status: "sent" }}
              done="Sent. The supplier sees it now."
            />
            {step("draft", "Back to draft", "plain")}
            {step("cancelled", "Cancel order", "danger")}
          </>
        )}
        {["sent", "accepted", "in_procurement", "rejected"].includes(p.status) &&
          step("cancelled", "Cancel order", "danger")}
        {p.status === "rejected" && step("draft", "Change and send again")}
        {["shipped", "partially_received"].includes(p.status) && d.lines.some((l) => l.shipped < l.quantity) && (
          <ActionForm
            path={`/purchase-orders/${id}/cancel-remaining`}
            label="Cancel what has not shipped"
            tone="danger"
            fields={[{ name: "note", label: "Reason", type: "textarea", required: true }]}
            confirm={{
              title: `Cancel what has not shipped on ${p.number}?`,
              text: "Those units cannot be put back on this order.",
              action: "Cancel units",
              keep: "Keep units",
            }}
          />
        )}
        {p.status === "received" && (
          <ActionForm
            path={`/purchase-orders/${id}/status`}
            label="Close order"
            body={{ status: "closed" }}
            confirm={{ title: `Close order ${p.number}?`, text: "It cannot be reopened." }}
          />
        )}
      </div>
      <Facts
        items={[
          [
            "Supplier",
            <Link key="s" href={`/admin/suppliers/${p.supplier_id}`}>
              {d.supplier?.name}
            </Link>,
          ],
          [
            "Total",
            <>
              {m(p.total_minor)}
              <br />
              <span className="soft">
                {usd(p.total_minor * Number(p.fx_rate))} at {Number(p.fx_rate)}, {day(p.fx_date)}
              </span>
            </>,
          ],
          ["Advance", `${m(paid)} recorded of ${m(wanted)}`],
          ["Ship by", day(p.expected_ship_date)],
          ["Payment terms", p.payment_terms],
          ["Supplier's answer", p.response_note],
          ["Notes", p.notes],
        ]}
      />
      <div className="cols">
        <div className="stack wide">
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
                { label: "Damaged", right: true, cell: (l) => l.damaged },
                { label: "Rejected", right: true, cell: (l) => l.rejected },
                { label: "Missing", right: true, cell: (l) => l.missing },
                { label: "Billed", right: true, cell: (l) => l.billed },
                { label: "Unit cost", right: true, cell: (l) => m(l.unit_cost_minor) },
                { label: "Amount", right: true, cell: (l) => m(l.quantity * l.unit_cost_minor) },
              ]}
            />
            {edit && (
              <ActionForm
                path={`/purchase-orders/${id}`}
                method="PUT"
                label="Edit draft"
                submit="Save changes"
                body={{ requisition_ids: [] }}
                fields={edit}
              />
            )}
            {d.lines.some((l) => l.damaged + l.rejected > 0) && (
              <ActionForm
                path="/supplier-returns"
                label="Return units to supplier"
                submit="Create return"
                body={{ purchase_order_id: id }}
                fields={[
                  { name: "reason", label: "Reason", type: "textarea", required: true },
                  {
                    name: "lines",
                    label: "Units going back",
                    type: "rows",
                    columns: [{ name: "quantity", label: "Quantity", type: "number", min: 0 }],
                    rows: d.lines
                      .filter((l) => l.damaged + l.rejected > 0)
                      .map((l) => ({
                        label: `${l.description}, ${l.damaged + l.rejected} damaged or rejected`,
                        fixed: { po_line_id: l.id },
                        values: { quantity: 0 },
                      })),
                  },
                ]}
              />
            )}
          </Section>
          <Section title="Shipments">
            <Table
              rows={d.shipped}
              id={(h) => h.id}
              empty="Nothing shipped yet."
              columns={[
                { label: "Shipment", cell: (h) => <Link href={`/admin/shipments/${h.id}`}>{h.number}</Link> },
                { label: "Status", cell: (h) => <Status value={h.status} /> },
                { label: "Expected", cell: (h) => day(h.expected_at) },
              ]}
            />
          </Section>
          <Section title="Bills">
            <Table
              rows={d.bills}
              id={(b) => b.id}
              empty="No bills yet."
              columns={[
                { label: "Bill", cell: (b) => <Link href={`/admin/bills/${b.id}`}>{b.number}</Link> },
                { label: "Supplier's number", cell: (b) => b.supplier_invoice_number },
                { label: "Status", cell: (b) => <Status value={b.status} /> },
                { label: "Total", right: true, cell: (b) => m(b.total_minor) },
              ]}
            />
            {live && (
              <ActionForm
                path="/supplier-bills"
                label="Enter a bill for the supplier"
                submit="Save bill"
                go="/admin/bills/{id}"
                body={{ purchase_order_id: id }}
                fields={[
                  { name: "supplier_invoice_number", label: "Supplier's invoice number", required: true },
                  { name: "invoice_date", label: "Invoice date", type: "date", required: true, value: today() },
                  {
                    name: "due_date",
                    label: "Due date",
                    type: "date",
                    help: "Left empty, the supplier's terms are used.",
                  },
                  { name: "other_charges_minor", label: `Other charges in ${p.currency}`, type: "money", value: 0 },
                  {
                    name: "lines",
                    label: "Billed units",
                    type: "rows",
                    columns: [
                      { name: "quantity", label: "Quantity", type: "number", min: 0 },
                      { name: "unit_cost_minor", label: "Unit cost", type: "money", required: true },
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
          <Section title="Advance payments">
            <Table
              rows={d.payments.filter((x) => x.kind === "advance")}
              id={(x) => x.id}
              empty="No advance recorded."
              columns={[
                { label: "Record", cell: (x) => x.number },
                { label: "Paid on", cell: (x) => day(x.paid_on) },
                { label: "Bank reference", cell: (x) => x.reference },
                { label: "Amount", right: true, cell: (x) => m(x.amount_minor) },
                { label: "Used on bills", right: true, cell: (x) => m(x.used) },
              ]}
            />
            {live && (
              <ActionForm
                once
                path="/supplier-payments"
                label="Record an advance you paid"
                submit="Record payment"
                done="Recorded. No money was moved by Alankara."
                body={{ purchase_order_id: id, bill_id: null }}
                fields={paymentFields(p.currency, Math.max(0, wanted - paid))}
              />
            )}
          </Section>
        </div>
        <div className="stack wide">
          <Section title="Progress">
            <ul className="log">
              {d.milestones.map((x) => (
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
            {!d.milestones.length && <p className="soft">The supplier adds progress here.</p>}
          </Section>
          <Section title="History">
            <Trail rows={d.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
const paymentFields = (currency: string, amount: number): Field[] => [
  { name: "amount_minor", label: `Amount in ${currency}`, type: "money", required: true, value: amount || null },
  { name: "paid_on", label: "Paid on", type: "date", required: true, value: today() },
  { name: "method", label: "How it was paid", required: true, placeholder: "Bank wire" },
  { name: "reference", label: "Bank reference", required: true },
  {
    name: "fx_rate",
    label: "Exchange rate used (optional)",
    placeholder: "0.0119",
    help: "US dollars for one unit. Left empty, the rate in Settings is used.",
  },
];
