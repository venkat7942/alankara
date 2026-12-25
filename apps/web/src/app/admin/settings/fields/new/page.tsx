import { entityOf, KIND_NAMES } from "@/components/ForWhat";
import { Head, one, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import FieldForm from "../FieldForm";
export const metadata = { title: "Add a field" };
export default async function NewField({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const entity = entityOf(one(await searchParams, "for")),
    [{ fields }, categories] = await Promise.all([api.get("/config/:entity", { entity }), api.get("/categories")]);
  return (
    <div className="stack wide">
      <Head
        title={`Add a field to ${KIND_NAMES[entity].toLowerCase()}`}
        back={[`/admin/settings/fields?for=${entity}`, "Fields"]}
      />
      <FieldForm entity={entity} others={fields} categories={categories} />
    </div>
  );
}
