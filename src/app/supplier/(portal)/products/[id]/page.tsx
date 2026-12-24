import { notFound } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { Negotiation, ProposalFacts } from "@/components/ProposalView";
import { proposalFields } from "@/components/supplierFields";
import { Documents, Head, kinds, Photos, Section } from "@/components/ui";
import Upload from "@/components/Upload";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import { photoLinks } from "@/services/admin";
export default async function Product({ params }: { params: Promise<{ id: string }> }) {
  const actor = await supplierPage(),
    { id } = await params,
    d = await read(actor, async (tx) => {
      const p = await base.find(tx, "proposals", { id });
      return (
        p && {
          p,
          docs: await base.list(tx, "documents", { owner_id: [id, p.product_id ?? id], uploaded: true }, "created_at"),
          messages: await base.list(tx, "proposal_messages", { proposal_id: id }, "created_at"),
        }
      );
    });
  if (!d) notFound();
  const { p } = d,
    photos = d.docs.filter((x) => x.kind === "photo"),
    move = (status: string, label: string, tone?: "plain") => (
      <ActionForm path={`/proposals/${id}/status`} label={label} body={{ status }} tone={tone} />
    ),
    open = ["draft", "submitted", "negotiating"].includes(p.status);
  return (
    <div className="stack wide">
      <Head title={p.name} back={["/supplier/products", "Your products"]} status={p.status} />
      {p.decision_note && <p>Our note: {p.decision_note}</p>}
      <div className="row">
        {p.status === "draft" && (
          <>
            {move("submitted", "Send to Alankara")}
            <ActionForm
              path={`/proposals/${id}`}
              method="PUT"
              label="Edit"
              submit="Save draft"
              fields={proposalFields(p)}
              body={{ variants: p.variants }}
            />
          </>
        )}
        {["submitted", "negotiating"].includes(p.status) && move("withdrawn", "Take it back", "plain")}
        {["rejected", "withdrawn"].includes(p.status) && move("draft", "Change and send again")}
      </div>
      <Section title="Photos">
        <Photos rows={photos} urls={await photoLinks(photos.map((x) => x.path))} />
        {open && <Upload ownerType="proposal" ownerId={id} kinds={kinds("photo")} />}
      </Section>
      <ProposalFacts p={p} />
      {p.status === "draft" && (
        <Section title="Variants">
          <p>If this product comes in sizes, languages or colors, list them. Saving replaces the list.</p>
          <ActionForm
            path={`/proposals/${id}`}
            method="PUT"
            label="Edit variants"
            submit="Save variants"
            body={Object.fromEntries(proposalFields(p).map((f) => [f.name, p[f.name as keyof typeof p]]))}
            fields={[
              {
                name: "variants",
                label: "Variants",
                type: "rows",
                addable: "Add another",
                columns: [
                  { name: "title", label: "Name", required: true, placeholder: "Large" },
                  { name: "attributes", label: "Options", type: "attributes", placeholder: "Size: Large" },
                  { name: "supplier_sku", label: "Your code" },
                ],
                rows: p.variants.length
                  ? p.variants.map((v: { title: string; supplier_sku: string; attributes: object }) => ({
                      values: { title: v.title, supplier_sku: v.supplier_sku, attributes: v.attributes as never },
                    }))
                  : undefined,
              },
            ]}
          />
        </Section>
      )}
      <div className="cols">
        <Negotiation p={p} rows={d.messages} side="supplier" />
        <Section title="Certificates and other documents">
          <Documents rows={d.docs.filter((x) => x.kind !== "photo")} mine={actor.userId} />
          {open && <Upload ownerType="proposal" ownerId={id} kinds={kinds("certificate", "video", "other")} />}
        </Section>
      </div>
    </div>
  );
}
