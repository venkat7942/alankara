import ActionForm from "@/components/ActionForm";
import { profileFields } from "@/components/supplierFields";
import { Documents, Head, kinds, Section } from "@/components/ui";
import Upload from "@/components/Upload";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export const metadata = { title: "Business profile" };
export default async function Profile() {
  const actor = await supplierPage(),
    d = await api.get("/supplier/profile");
  return (
    <div className="stack wide">
      <Head title="Business profile" />
      <ActionForm
        open
        path="/supplier/profile"
        method="PUT"
        label="Your business"
        submit="Save profile"
        fields={profileFields(d)}
      />
      <Section title="Registration and export documents">
        <Documents rows={d.documents} mine={actor.userId} />
        <Upload ownerType="supplier" ownerId={actor.supplierId} kinds={kinds("certificate", "other")} />
      </Section>
    </div>
  );
}
