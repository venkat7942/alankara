import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { detailFacts } from "@/components/details";
import Disputes from "@/components/Disputes";
import RecordBar from "@/components/RecordBar";
import RelatedList, { Jump } from "@/components/RelatedList";
import {
  addressText,
  day,
  Documents,
  Facts,
  kinds,
  money,
  Section,
  Status,
  Steps,
  Table,
  Trail,
  usd,
  type Search,
} from "@/components/ui";
import Upload from "@/components/Upload";
import type { Values } from "@alankara/shared/utilities/fields";
import { today } from "@alankara/shared/utilities/dates";
import { api } from "@/client/api";
import { relatedOf } from "@/client/columns";
import { beside } from "@/client/lists";
import { staffPage } from "@/client/session";
import { supplierList } from "../list";

export const metadata = { title: "Supplier" };
export default async function Supplier({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const actor = await staffPage(),
    { id } = await params;
  const [d, config, near] = await Promise.all([
    api.get("/suppliers/:id", { id }),
    api.get("/config/:entity", { entity: "supplier" }),
    beside("/admin/suppliers", id, await searchParams, supplierList),
  ]);
  const next =
      (
        {
          under_review: [["approved", "Approve supplier"]],
          approved: [["suspended", "Suspend"]],
          active: [["suspended", "Suspend"]],
          suspended: [["active", "Make active again"]],
        } as Record<string, [string, string][]>
      )[d.status] ?? [],
    buyable = ["approved", "active"].includes(d.status),
    step = ([to, label]: [string, string]) => (
      <ActionForm
        key={to}
        path={`/suppliers/${id}/status`}
        label={label}
        body={{ status: to }}
        tone={to === "suspended" ? "danger" : undefined}
        fields={[{ name: "note", label: "Note (optional)", type: "textarea" }]}
      />
    );
  const lists: Record<string, [title: string, count: number, body: React.ReactNode]> = {
    products: [
      "Agreed prices",
      d.products.length,
      <RelatedList
        key="p"
        id="products"
        title="Agreed prices"
        rows={d.products}
        rowId={(x) => x.variant_id}
        empty="Prices are kept from every purchase and approved proposal."
        columns={[
          {
            label: "Product",
            cell: (x) => (
              <>
                {x.name}
                <br />
                <span className="soft">{x.sku}</span>
              </>
            ),
          },
          { label: "Cost", right: true, cell: (x) => money(x.unit_cost_minor, x.currency) },
          { label: "About", right: true, cell: (x) => usd(x.usd) },
          { label: "Minimum", right: true, cell: (x) => x.moq },
          { label: "Lead time", right: true, cell: (x) => `${x.lead_time_days} days` },
        ]}
      />,
    ],
    purchase_orders: [
      "Purchase orders",
      d.orders.length,
      <RelatedList
        key="o"
        id="purchase_orders"
        title="Purchase orders"
        rows={d.orders}
        rowId={(o) => o.id}
        empty="Nothing bought here yet."
        add={
          buyable && (
            <Link className="btn plain" href={`/admin/purchase-orders/new?supplier=${id}`}>
              New order
            </Link>
          )
        }
        columns={[
          { label: "Order", cell: (o) => <Link href={`/admin/purchase-orders/${o.id}`}>{o.number}</Link> },
          { label: "Status", cell: (o) => <Status value={o.status} entity="purchase_order" /> },
          { label: "Made on", cell: (o) => day(o.created_at) },
          { label: "Total", right: true, cell: (o) => money(o.total_minor, o.currency) },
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
        empty="No bills yet. A bill is entered on its purchase order."
        columns={[
          { label: "Bill", cell: (b) => <Link href={`/admin/bills/${b.id}`}>{b.number}</Link> },
          { label: "Their number", cell: (b) => b.supplier_invoice_number },
          { label: "Status", cell: (b) => <Status value={b.status} entity="supplier_bill" /> },
          { label: "Due", cell: (b) => day(b.due_date) },
          {
            label: "Still owed",
            right: true,
            cell: (b) =>
              b.status === "rejected" ? "" : money(b.total_minor - b.credited_minor - b.paid_minor, b.currency),
          },
        ]}
      />,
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
        empty="No payments written down."
        columns={[
          { label: "Record", cell: (x) => x.number },
          { label: "For", cell: (x) => x.order_number },
          { label: "Paid on", cell: (x) => day(x.paid_on) },
          { label: "Reference", cell: (x) => x.reference },
          { label: "Amount", right: true, cell: (x) => money(x.amount_minor, x.currency) },
        ]}
      >
        {d.free_credits.map((c) => (
          <div key={c.id} className="box stack tight">
            <p>
              {money(c.free, c.currency)} of credit {c.number} is not used. It lowers the next bill you approve.
            </p>
            <ActionForm
              once
              path={`/supplier-credits/${c.id}/returned`}
              label="They paid it back instead"
              submit="Write it down"
              done="Written down. No money was moved by Alankara."
              fields={[
                {
                  name: "amount_minor",
                  label: `Amount in ${c.currency}`,
                  type: "money",
                  required: true,
                  value: c.free,
                },
                { name: "used_on", label: "Received on", type: "date", required: true, value: today() },
                { name: "reference", label: "Bank reference", required: true },
              ]}
            />
          </div>
        ))}
      </RelatedList>,
    ],
    disputes: ["Disputes", d.disputes.length, <Disputes key="x" rows={d.disputes} />],
    documents: [
      "Documents",
      d.documents.length,
      <section key="d" className="stack" id="documents">
        <h2>
          Documents <span className="soft num">({d.documents.length})</span>
        </h2>
        <Documents rows={d.documents} mine={actor.userId} />
        <Upload ownerType="supplier" ownerId={id} kinds={kinds("certificate", "other")} />
      </section>,
    ],
    notes: [
      "Notes",
      d.notes.length,
      <section key="n" className="stack" id="notes">
        <h2>
          Notes <span className="soft num">({d.notes.length})</span>
        </h2>
        <p className="soft small">Suppliers never see these.</p>
        <ul className="log">
          {d.notes.map((n) => (
            <li key={n.id} className="pre">
              {n.body}
              <br />
              <span className="soft small">{day(n.created_at)}</span>
            </li>
          ))}
        </ul>
        <ActionForm
          path={`/suppliers/${id}/notes`}
          label="Add note"
          fields={[{ name: "body", label: "Note", type: "textarea", required: true }]}
        />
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
  const shown = await relatedOf("supplier", lists);
  return (
    <div className="stack wide">
      <RecordBar
        crumbs={[["/admin/suppliers", "Suppliers"]]}
        title={d.name}
        status={d.status}
        entity="supplier"
        beside={near}
        more={
          <>
            {!d.portal && d.email && (
              <ActionForm
                path={`/suppliers/${id}/invitations`}
                label={d.status === "invited" ? "Make a new invitation link" : "Give them a login"}
                tone="plain"
                show="invitation_link"
                done="New link. An older one no longer works. Send it to them yourself, or let the email do it."
              />
            )}
            {next.filter(([to]) => to === "suspended").map(step)}
          </>
        }
      >
        <Link className="btn plain" href={`/admin/suppliers/${id}/edit`}>
          Edit
        </Link>
        {buyable && (
          <Link className="btn" href={`/admin/purchase-orders/quick?supplier=${id}`}>
            Quick purchase
          </Link>
        )}
      </RecordBar>
      {d.portal || d.status === "invited" ? (
        <Steps all={["invited", "registered", "under_review", "approved", "active"]} at={d.status} />
      ) : (
        <p className="soft">You keep this supplier&apos;s records yourself. They have no login.</p>
      )}
      {next.some(([to]) => to !== "suspended") && (
        <div className="row">{next.filter(([to]) => to !== "suspended").map(step)}</div>
      )}
      <Facts
        items={[
          ["Contact", d.contact_name],
          ["Phone", d.phone && <a href={`tel:${d.phone.replace(/[^+\d]/g, "")}`}>{d.phone}</a>],
          ["Email", d.email && <a href={`mailto:${d.email}`}>{d.email}</a>],
          [
            "Address",
            addressText(d.address as Record<string, string>) && (
              <span className="pre">{addressText(d.address as Record<string, string>)}</span>
            ),
          ],
          ["GST number", d.tax_registration],
          [
            "Payment terms",
            [d.payment_terms, d.payment_terms_days ? `${d.payment_terms_days} days` : "At once"]
              .filter(Boolean)
              .join(", "),
          ],
          ["Currency", d.default_currency],
          ...detailFacts(config.fields, d.details as Values),
        ]}
      />
      {d.balance.length > 0 && (
        <Section title="Balance">
          <Table
            rows={d.balance}
            id={(b) => b.currency}
            empty=""
            columns={[
              { label: "Currency", cell: (b) => b.currency },
              { label: "Billed", right: true, cell: (b) => money(b.billed, b.currency) },
              { label: "Credits", right: true, cell: (b) => money(b.credited, b.currency) },
              { label: "Paid", right: true, cell: (b) => money(b.paid, b.currency) },
              { label: "Advance left", right: true, cell: (b) => money(b.advances, b.currency) },
              {
                label: "Owed",
                right: true,
                cell: (b) => money(b.billed - b.credited - (b.paid - b.advances), b.currency),
              },
            ]}
          />
        </Section>
      )}
      <Jump lists={shown.map(([k, [t, n]]) => [k, t, n])} />
      {shown.map(([k, [, , body]]) => (
        <div key={k}>{body}</div>
      ))}
    </div>
  );
}
