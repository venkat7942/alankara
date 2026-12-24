import ActionForm from "@/components/ActionForm";
import { profileFields } from "@/components/supplierFields";
import { Documents, Head, kinds, Section } from "@/components/ui";
import Upload from "@/components/Upload";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
export const metadata = { title: "Business profile" };
export default async function Profile() {
  const actor = await supplierPage(),
    d = await read(actor, async (tx) => ({
      s: (await base.find(tx, "suppliers", { id: actor.supplierId }))!,
      docs: await base.list(tx, "documents", { owner_type: "supplier", owner_id: actor.supplierId, uploaded: true }),
    }));
  return (
    <div className="stack wide">
      <Head title="Business profile" />
      <ActionForm
        open
        path="/supplier/profile"
        method="PUT"
        label="Your business"
        submit="Save profile"
        fields={profileFields(d.s)}
      />
      <Section title="Registration and export documents">
        <Documents rows={d.docs} mine={actor.userId} />
        <Upload ownerType="supplier" ownerId={actor.supplierId} kinds={kinds("certificate", "other")} />
      </Section>
    </div>
  );
}
