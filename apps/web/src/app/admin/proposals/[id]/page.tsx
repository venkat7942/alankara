import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { Negotiation, ProposalFacts } from "@/components/ProposalView";
import { Documents, Head, money, Photos, Section, Status, Table, Trail, usd, Steps } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export default async function Proposal({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params;
  const d = await api.get("/proposals/:id", { id });
  const p = d,
    photos = d.documents.filter((x) => x.kind === "photo"),
    open = ["submitted", "negotiating"].includes(p.status);
  return (
    <div className="stack wide">
      <Head title={p.name} back={["/admin/proposals", "Supplier proposals"]} status={p.status} entity="proposal" />
      <Steps all={["draft", "submitted", "approved"]} at={p.status === "negotiating" ? "submitted" : p.status} />
      <p>
        From <Link href={`/admin/suppliers/${p.supplier_id}`}>{d.supplier?.name}</Link>
        {p.product_id && (
          <>
            . <Link href={`/admin/products/${p.product_id}`}>Open the product</Link>
          </>
        )}
      </p>
      {open && (
        <div className="row">
          <ActionForm
            path={`/proposals/${id}/decision`}
            label="Approve product"
            body={{ approve: true }}
            fields={[
              { name: "sku", label: "SKU for this product", required: true, help: "Variants get -1, -2 and so on." },
              { name: "note", label: "Note to supplier (optional)", type: "textarea" },
            ]}
          />
          <ActionForm
            path={`/proposals/${id}/decision`}
            label="Reject"
            tone="danger"
            body={{ approve: false }}
            fields={[{ name: "note", label: "Reason, shown to the supplier", type: "textarea", required: true }]}
          />
        </div>
      )}
      <Photos rows={photos} />
      <div className="cols">
        <div className="stack wide">
          <ProposalFacts p={p} />
          <Section title={p.category ? `Other suppliers in ${p.category}` : "Other suppliers"}>
            <Table
              rows={d.similar}
              id={(r) => r.id}
              empty="No other offers in this category yet."
              columns={[
                { label: "Product", cell: (r) => <Link href={`/admin/proposals/${r.id}`}>{r.name}</Link> },
                { label: "Supplier", cell: (r) => r.supplier_name },
                { label: "Cost", right: true, cell: (r) => money(r.unit_cost_minor, r.currency) },
                { label: "About", right: true, cell: (r) => usd(r.usd) },
                { label: "Minimum", right: true, cell: (r) => r.moq },
                { label: "Lead time", right: true, cell: (r) => `${r.lead_time_days} days` },
                { label: "Status", cell: (r) => <Status value={r.status} /> },
              ]}
            />
          </Section>
          <Section title="Documents">
            <Documents rows={d.documents.filter((x) => x.kind !== "photo")} mine={actor.userId} />
          </Section>
        </div>
        <div className="stack wide">
          <Negotiation p={p} rows={d.messages} side="business" />
          <Section title="History">
            <Trail rows={d.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
