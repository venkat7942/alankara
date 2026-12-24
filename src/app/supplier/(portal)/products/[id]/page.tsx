import ActionForm from "@/components/ActionForm";
import { Negotiation, ProposalFacts } from "@/components/ProposalView";
import { proposalFields } from "@/components/supplierFields";
import { Documents, Head, kinds, Photos, Section } from "@/components/ui";
import Upload from "@/components/Upload";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export default async function Product({ params }: { params: Promise<{ id: string }> }) {
  const actor = await supplierPage(),
    { id } = await params,
    d = await api.get("/supplier/products/:id", { id });
  const p = d,
    photos = d.documents.filter((x) => x.kind === "photo"),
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
        <Photos rows={photos} />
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
          <Documents rows={d.documents.filter((x) => x.kind !== "photo")} mine={actor.userId} />
          {open && <Upload ownerType="proposal" ownerId={id} kinds={kinds("certificate", "video", "other")} />}
        </Section>
      </div>
    </div>
  );
}
