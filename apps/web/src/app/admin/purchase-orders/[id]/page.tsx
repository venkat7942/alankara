import Link from "next/link";
import ActionForm, { type Field } from "@/components/ActionForm";
import { detailFacts } from "@/components/details";
import Disputes, { OpenDispute } from "@/components/Disputes";
import GuidePanel from "@/components/GuidePanel";
import RecordBar from "@/components/RecordBar";
import RelatedList, { Jump } from "@/components/RelatedList";
import { today } from "@alankara/shared/utilities/dates";
import { DUE, INCOTERMS, MOMENTS, type Incoterm } from "@alankara/shared/utilities/buying";
import type { Values } from "@alankara/shared/utilities/fields";
import {
  day,
  Documents,
  Facts,
  kinds,
  money,
  Section,
  Status,
  Steps,
  Table,
  time,
  Trail,
  usd,
  type Search,
} from "@/components/ui";
import Upload from "@/components/Upload";
import { api } from "@/client/api";
import { relatedOf } from "@/client/columns";
import { beside } from "@/client/lists";
import { staffPage } from "@/client/session";
import { orderList } from "../list";

export const metadata = { title: "Purchase order" };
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
/** What the supplier told you on the phone or by message. A supplier with a login answers there. */
const ANSWERS: Record<string, [to: string, label: string][]> = {
  sent: [
    ["accepted", "They accepted"],
    ["rejected", "They said no"],
  ],
  accepted: [["in_procurement", "They started on it"]],
  in_procurement: [["ready_to_ship", "It is ready to ship"]],
};
export default async function Order({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const actor = await staffPage(),
    { id } = await params;
  const [d, config, near] = await Promise.all([
    api.get("/purchase-orders/:id", { id }),
    api.get("/config/:entity", { entity: "purchase_order" }),
    beside("/admin/purchase-orders", id, await searchParams, orderList),
  ]);
  const p = d,
    m = (n: number) => money(n, p.currency),
    note: Field[] = [{ name: "note", label: "Note (optional)", type: "textarea" }],
    paid = d.payments.filter((x) => x.kind === "advance").reduce((n, x) => n + x.amount_minor, 0),
    wanted = Math.round((p.total_minor * p.advance_bp) / 10000),
    due = d.schedule.filter((t) => t.state === "due").reduce((n, t) => n + t.left_minor, 0),
    open = !["cancelled", "closed", "rejected"].includes(p.status);
  const step = (status: string, label: string, tone?: "danger" | "plain") => (
    <ActionForm
      key={status}
      path={`/purchase-orders/${id}/status`}
      label={label}
      body={{ status }}
      tone={tone ?? "main"}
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
  const live =
    p.kind !== "replacement" && !["draft", "approved", "sent", "rejected", "cancelled", "closed"].includes(p.status);
  const shippable =
    ["ready_to_ship", "shipped", "partially_received"].includes(p.status) &&
    d.lines.some((l) => l.shipped < l.quantity);
  const advance = (tone: "main" | "plain" | "danger") => (
    <ActionForm
      once
      tone={tone}
      path="/supplier-payments"
      label="Record an advance you paid"
      submit="Record payment"
      done="Recorded. No money was moved by Alankara."
      body={{ purchase_order_id: id, bill_id: null }}
      fields={paymentFields(p.currency, d.schedule.length ? due : Math.max(0, wanted - paid))}
    />
  );
  const enterBill = (tone: "main" | "plain" | "danger") => (
    <ActionForm
      tone={tone}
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
  );
  const answer = (to: string, label: string, tone: "main" | "plain" | "danger") => (
    <ActionForm
      key={to}
      path={`/purchase-orders/${id}/response`}
      label={label}
      tone={tone}
      body={{ status: to }}
      fields={[
        {
          name: "note",
          label: to === "rejected" ? "Why they said no" : "What they said (optional)",
          type: "textarea",
          required: to === "rejected",
        },
      ]}
    />
  );
  const actions: React.ComponentProps<typeof GuidePanel>["actions"] = {
    approve: (tone) => (
      <ActionForm
        path={`/purchase-orders/${id}/status`}
        label="Approve order"
        tone={tone}
        body={{ status: "approved" }}
      />
    ),
    send: (tone) => (
      <ActionForm
        path={`/purchase-orders/${id}/status`}
        label={d.portal ? "Send to supplier" : "I sent it to them"}
        tone={tone}
        body={{ status: "sent" }}
        done={d.portal ? "Sent. The supplier sees it now." : "Marked as sent."}
      />
    ),
    accepted: (tone) => (
      <div className="row">
        {answer("accepted", "They accepted", tone)}
        {answer("rejected", "They said no", "danger")}
      </div>
    ),
    started: (tone) => answer("in_procurement", "They started on it", tone),
    ready: (tone) => answer("ready_to_ship", "It is ready to ship", tone),
    redraft: () => step("draft", "Change and send again"),
    advance,
    enter_bill: enterBill,
    close: (tone) => (
      <ActionForm
        path={`/purchase-orders/${id}/status`}
        label="Close order"
        tone={tone}
        body={{ status: "closed" }}
        confirm={{ title: `Close order ${p.number}?`, text: "It cannot be reopened." }}
      />
    ),
  };
  const more = [
    ...(d.guide.recommendedAction?.key !== "accepted" && ANSWERS[p.status]
      ? ANSWERS[p.status]!.filter(
          ([to]) => ({ in_procurement: "started", ready_to_ship: "ready" })[to] !== d.guide.recommendedAction?.key,
        ).map(([to, label]) => answer(to, label, to === "rejected" ? "danger" : "plain"))
      : []),
    p.status === "approved" && step("draft", "Back to draft", "plain"),
    p.status === "received" && d.guide.recommendedAction?.key !== "close" && (
      <div key="close">{actions.close!("plain")}</div>
    ),
    ["draft", "approved", "sent", "accepted", "in_procurement", "rejected"].includes(p.status) &&
      step("cancelled", "Cancel order", "danger"),
    ["shipped", "partially_received"].includes(p.status) && d.lines.some((l) => l.shipped < l.quantity) && (
      <ActionForm
        key="rest"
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
    ),
  ].filter(Boolean);
  const lists: Record<string, [title: string, count: number, body: React.ReactNode]> = {
    schedule: [
      "Payment schedule",
      d.schedule.length,
      <RelatedList
        key="t"
        id="schedule"
        title="Payment schedule"
        rows={d.schedule.map((t, i) => ({ ...t, i }))}
        rowId={(t) => t.i}
        empty={p.payment_terms || "No schedule. The bill is due after the supplier's usual days."}
        columns={[
          { label: "Part", cell: (t) => `${t.percent_bp / 100}%` },
          { label: "Due", cell: (t) => (t.due_when === "date" ? `on ${day(t.due_on)}` : DUE[t.due_when]) },
          { label: "Amount", right: true, cell: (t) => m(t.amount_minor) },
          { label: "Still to pay", right: true, cell: (t) => m(t.left_minor) },
          {
            label: "State",
            cell: (t) =>
              t.state === "paid" ? (
                <span className="pill done">Paid</span>
              ) : t.state === "due" ? (
                <span className="pill wait">Due since {day(t.since)}</span>
              ) : (
                <span className="pill">Later</span>
              ),
          },
        ]}
      >
        {open && p.status !== "draft" && p.kind !== "replacement" && (
          <ActionForm
            path={`/purchase-orders/${id}/payment-terms`}
            method="PUT"
            label="Change the schedule"
            submit="Save schedule"
            intro="The parts add up to 100%."
            fields={[
              {
                name: "terms",
                label: "Parts, together 100%",
                type: "rows",
                addable: "Add a part",
                columns: [
                  { name: "percent_bp", label: "Percent", type: "percent", required: true },
                  {
                    name: "due_when",
                    label: "Due",
                    type: "select",
                    value: "inspected",
                    options: MOMENTS.map((x) => ({ value: x, label: DUE[x] })),
                  },
                  { name: "due_on", label: "Date, if on a date", type: "date" },
                ],
                rows: d.schedule.length
                  ? d.schedule.map((t) => ({
                      values: { percent_bp: t.percent_bp, due_when: t.due_when, due_on: t.due_on ?? "" },
                    }))
                  : undefined,
              },
            ]}
          />
        )}
      </RelatedList>,
    ],
    shipments: [
      "Shipments",
      d.shipments.length,
      <RelatedList
        key="s"
        id="shipments"
        title="Shipments"
        rows={d.shipments}
        rowId={(h) => h.id}
        empty="Nothing shipped yet."
        add={
          shippable && (
            <Link className="btn plain" href={`/admin/shipments/new?order=${id}`}>
              New shipment
            </Link>
          )
        }
        columns={[
          { label: "Shipment", cell: (h) => <Link href={`/admin/shipments/${h.id}`}>{h.number}</Link> },
          { label: "Status", cell: (h) => <Status value={h.status} entity="shipment" /> },
          { label: "Expected", cell: (h) => day(h.expected_at) },
        ]}
      />,
    ],
    bills: [
      "Bills",
      d.bills.length,
      <RelatedList
        key="b"
        id="bills"
        title="Bills"
        rows={d.bills}
        rowId={(b) => b.id}
        empty="No bills yet."
        columns={[
          { label: "Bill", cell: (b) => <Link href={`/admin/bills/${b.id}`}>{b.number}</Link> },
          { label: "Supplier's number", cell: (b) => b.supplier_invoice_number },
          { label: "Status", cell: (b) => <Status value={b.status} entity="supplier_bill" /> },
          { label: "Total", right: true, cell: (b) => m(b.total_minor) },
        ]}
      >
        {live && enterBill("plain")}
      </RelatedList>,
    ],
    payments: [
      "Payments",
      d.payments.length,
      <RelatedList
        key="y"
        id="payments"
        title="Payments"
        rows={d.payments}
        rowId={(x) => x.id}
        empty="No payment recorded."
        columns={[
          { label: "Record", cell: (x) => `${x.number}, ${x.kind}` },
          { label: "Paid on", cell: (x) => day(x.paid_on) },
          { label: "Reference", cell: (x) => x.reference },
          { label: "Amount", right: true, cell: (x) => m(x.amount_minor) },
          { label: "Used on bills", right: true, cell: (x) => m(x.used) },
        ]}
      >
        {live && advance("plain")}
      </RelatedList>,
    ],
    disputes: [
      "Disputes",
      d.disputes.length,
      <Disputes
        key="x"
        rows={d.disputes}
        add={
          live && (
            <OpenDispute
              lines={d.lines
                .filter((l) => l.received + l.missing > 0)
                .map((l) => ({
                  po_line_id: l.id,
                  label: l.description,
                  bad: l.damaged + l.rejected + l.missing,
                }))}
            />
          )
        }
      />,
    ],
    documents: [
      "Documents",
      d.documents.length,
      <section key="d" className="stack" id="documents">
        <h2>
          Documents <span className="soft num">({d.documents.length})</span>
        </h2>
        <Documents rows={d.documents} mine={actor.userId} />
        <Upload ownerType="purchase_order" ownerId={id} kinds={kinds("invoice", "certificate", "other")} />
      </section>,
    ],
    progress: [
      "Progress",
      d.milestones.length,
      <section key="g" className="stack" id="progress">
        <h2>
          Progress <span className="soft num">({d.milestones.length})</span>
        </h2>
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
        {["accepted", "in_procurement"].includes(p.status) && (
          <ActionForm
            path={`/purchase-orders/${id}/milestones`}
            label="Add progress"
            fields={[
              { name: "title", label: "What was done", required: true },
              { name: "percent", label: "How far along, %", type: "number", min: 0, max: 100, required: true },
              { name: "note", label: "Note", type: "textarea" },
            ]}
          />
        )}
      </section>,
    ],
    history: [
      "History",
      d.history.length,
      <section key="h" className="stack" id="history">
        <h2>
          History <span className="soft num">({d.history.length})</span>
        </h2>
        <Trail rows={d.history} />
      </section>,
    ],
  };
  const shown = await relatedOf("purchase_order", lists);
  return (
    <div className="stack wide">
      <RecordBar
        crumbs={[["/admin/purchase-orders", "Purchase orders"]]}
        title={p.number}
        status={p.status}
        entity="purchase_order"
        pills={
          p.kind === "direct" ? (
            <span className="pill">Quick purchase</span>
          ) : (
            p.kind === "replacement" && <span className="pill">Free replacement</span>
          )
        }
        beside={near}
        more={more.length > 0 && more}
      >
        <a className="btn plain" href={`/api/v1/purchase-orders/${id}/pdf`} target="_blank" rel="noopener">
          Open PDF
        </a>
        {p.status === "draft" && (
          <Link className="btn plain" href={`/admin/purchase-orders/${id}/edit`}>
            Edit
          </Link>
        )}
      </RecordBar>
      <Steps all={p.kind === "order" ? PATH : PATH.slice(3)} at={p.status} />
      <GuidePanel guide={d.guide} actions={actions} />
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
          ["Tax in the cost", p.tax_cost_minor > 0 && m(p.tax_cost_minor)],
          ["Tax to claim back", p.tax_recoverable_minor > 0 && m(p.tax_recoverable_minor)],
          ["Advance", wanted > 0 && `${m(paid)} recorded of ${m(wanted)}`],
          ["Ready to ship by", day(p.expected_ship_date)],
          ["Price includes", p.incoterm && INCOTERMS[p.incoterm as Incoterm].label],
          ["Supplier's answer", p.response_note],
          ["Notes", p.notes],
          ...detailFacts(config.fields, p.details as Values),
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
            { label: "Damaged", right: true, cell: (l) => l.damaged },
            { label: "Rejected", right: true, cell: (l) => l.rejected },
            { label: "Missing", right: true, cell: (l) => l.missing },
            { label: "Billed", right: true, cell: (l) => l.billed },
            { label: "Unit cost", right: true, cell: (l) => m(l.unit_cost_minor) },
            { label: "Amount", right: true, cell: (l) => m(l.quantity * l.unit_cost_minor) },
          ]}
        />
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
      <Jump lists={shown.map(([k, [t, n]]) => [k, t, n])} />
      {shown.map(([k, [, , body]]) => (
        <div key={k}>{body}</div>
      ))}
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
