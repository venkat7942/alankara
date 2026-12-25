import { api } from "@/client/api";
import { draftOf } from "@/client/drafts";
import { staffPage } from "@/client/session";
import { choices } from "@/components/options";
import { one, type Search } from "@/components/ui";
import SupplierForm from "../SupplierForm";
import { NEW_SUPPLIER } from "../data";

export const metadata = { title: "Add a supplier" };
export default async function NewSupplier({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    [draft, config, { currencies }] = await Promise.all([
      draftOf(s),
      api.get("/config/:entity", { entity: "supplier" }),
      choices(),
    ]);
  return (
    <SupplierForm
      first={{ ...NEW_SUPPLIER, name: one(s, "name") }}
      draft={draft}
      config={config}
      currencies={currencies}
    />
  );
}
