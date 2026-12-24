import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { Negotiation, ProposalFacts } from "@/components/ProposalView";
import { Documents, Head, money, Photos, Section, Status, Table, Trail, usd } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { photoLinks } from "@/services/admin";
export default async function Proposal({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params;
  const d = await read(actor, async (tx) => {
    const p = await base.find(tx, "proposals", { id });
    return (
      p && {
        p,
        supplier: await base.find(tx, "suppliers", { id: p.supplier_id }),
        docs: await base.list(tx, "documents", { owner_id: [id, p.product_id ?? id], uploaded: true }, "created_at"),
        messages: await base.list(tx, "proposal_messages", { proposal_id: id }, "created_at"),
        similar: await views.comparable(tx, id),
        history: await base.list(tx, "status_history", { entity_type: "proposal", entity_id: id }, "id", true),
      }
    );
  });
  if (!d || d.p.status === "draft") notFound();
  const { p } = d,
    photos = d.docs.filter((x) => x.kind === "photo"),
    open = ["submitted", "negotiating"].includes(p.status);
  return (
    <div className="stack wide">
      <Head title={p.name} back={["/admin/proposals", "Product proposals"]} status={p.status} />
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
      <Photos rows={photos} urls={await photoLinks(photos.map((x) => x.path))} />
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
            <Documents rows={d.docs.filter((x) => x.kind !== "photo")} mine={actor.userId} />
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
