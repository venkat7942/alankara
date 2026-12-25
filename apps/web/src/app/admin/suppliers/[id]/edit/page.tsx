import type { Values } from "@alankara/shared/utilities/fields";
import { api } from "@/client/api";
import { draftOf } from "@/client/drafts";
import { staffPage } from "@/client/session";
import { choices } from "@/components/options";
import type { Search } from "@/components/ui";
import SupplierForm from "../../SupplierForm";
import { NEW_SUPPLIER, type SupplierData } from "../../data";

export const metadata = { title: "Change a supplier" };
export default async function EditSupplier({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  await staffPage();
  const { id } = await params,
    [d, draft, config, { currencies }] = await Promise.all([
      api.get("/suppliers/:id", { id }),
      draftOf(await searchParams),
      api.get("/config/:entity", { entity: "supplier" }),
      choices(),
    ]);
  const first = Object.fromEntries(
    Object.keys(NEW_SUPPLIER).map((k) => [k, d[k as keyof typeof d]]),
  ) as unknown as SupplierData;
  return (
    <SupplierForm
      id={id}
      first={{ ...first, details: d.details as Values, record: id }}
      draft={draft}
      config={config}
      currencies={currencies}
    />
  );
}
