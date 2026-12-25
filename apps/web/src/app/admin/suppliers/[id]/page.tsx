import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import {
  addressText,
  day,
  Documents,
  Facts,
  Head,
  kinds,
  money,
  Section,
  Status,
  Table,
  Trail,
  usd,
  Steps,
} from "@/components/ui";
import Upload from "@/components/Upload";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export default async function Supplier({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params;
  const d = await api.get("/suppliers/:id", { id });
  const s = d,
    next =
      (
        {
          under_review: [["approved", "Approve supplier"]],
          approved: [["suspended", "Suspend"]],
          active: [["suspended", "Suspend"]],
          suspended: [["active", "Make active again"]],
        } as Record<string, [string, string][]>
      )[s.status] ?? [];
  return (
    <div className="stack wide">
      <Head title={s.name} back={["/admin/suppliers", "Suppliers"]} status={s.status} entity="supplier" />
      <Steps all={["invited", "registered", "under_review", "approved", "active"]} at={s.status} />
      <div className="row">
        {next.map(([to, label]) => (
          <ActionForm
            key={to}
            path={`/suppliers/${id}/status`}
            label={label}
            body={{ status: to }}
            tone={to === "suspended" ? "danger" : undefined}
            fields={[{ name: "note", label: "Note (optional)", type: "textarea" }]}
          />
        ))}
        {s.status === "invited" && (
          <ActionForm
            path={`/suppliers/${id}/invitations`}
            label="Make a new invitation link"
            show="invitation_link"
            done="New link. The old one no longer works."
          />
        )}
      </div>
      <Facts
        items={[
          [
            "Contact",
            <>
              {s.contact_name}
              <br />
              {s.phone}
            </>,
          ],
          [
            "Email",
            <a key="m" href={`mailto:${s.email}`}>
              {s.email}
            </a>,
          ],
          [
            "Address",
            <span key="a" className="pre">
              {addressText(s.address)}
            </span>,
          ],
          ["Tax registration", s.tax_registration],
          ["Payment terms", `${s.payment_terms} ${s.payment_terms_days} days`],
          ["Currency", s.default_currency],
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
      <div className="cols">
        <div className="stack wide">
          <Section title="Purchase orders">
            <Table
              rows={d.orders}
              id={(o) => o.id}
              empty="No orders yet."
              columns={[
                { label: "Order", cell: (o) => <Link href={`/admin/purchase-orders/${o.id}`}>{o.number}</Link> },
                { label: "Status", cell: (o) => <Status value={o.status} entity="purchase_order" /> },
                { label: "Total", right: true, cell: (o) => money(o.total_minor, o.currency) },
              ]}
            />
          </Section>
          <Section title="Agreed costs">
            <Table
              rows={d.products}
              id={(p) => p.variant_id}
              empty="Approve a proposal to add costs."
              columns={[
                {
                  label: "Product",
                  cell: (p) => (
                    <>
                      {p.name}
                      <br />
                      <span className="soft">{p.sku}</span>
                    </>
                  ),
                },
                { label: "Cost", right: true, cell: (p) => money(p.unit_cost_minor, p.currency) },
                { label: "About", right: true, cell: (p) => usd(p.usd) },
                { label: "Minimum", right: true, cell: (p) => p.moq },
                { label: "Lead time", right: true, cell: (p) => `${p.lead_time_days} days` },
              ]}
            />
          </Section>
          <Section title="Documents">
            <Documents rows={d.documents} mine={actor.userId} />
            <Upload ownerType="supplier" ownerId={id} kinds={kinds("certificate", "other")} />
          </Section>
        </div>
        <div className="stack wide">
          <Section title="Internal notes">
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
          </Section>
          <Section title="History">
            <Trail rows={d.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
