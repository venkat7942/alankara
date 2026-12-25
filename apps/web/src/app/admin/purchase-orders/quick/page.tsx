import { today } from "@alankara/shared/utilities/dates";
import { api } from "@/client/api";
import { draftOf } from "@/client/drafts";
import { staffPage } from "@/client/session";
import { line } from "@/components/lines";
import { choices } from "@/components/options";
import { one, type Search } from "@/components/ui";
import QuickForm from "./QuickForm";

export const metadata = { title: "Quick purchase" };
export default async function QuickPurchase({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    [draft, config, o, costs, settings] = await Promise.all([
      draftOf(s),
      api.get("/config/:entity", { entity: "purchase_order" }),
      choices(),
      api.get("/supplier-prices"),
      api.get("/settings"),
    ]);
  return (
    <QuickForm
      draft={draft}
      config={config}
      suppliers={o.buyable}
      currencies={o.currencies}
      warehouses={o.warehouses}
      known={o.variants.map((v) => ({ id: v.value, label: v.label }))}
      costs={costs}
      rates={[...new Set(settings.rates.map((r) => r.currency))]}
      first={{
        supplier_id: one(s, "supplier"),
        shop: { name: "", phone: "", place: "" },
        invoice_number: "",
        invoice_date: today(),
        currency: "INR",
        fx_rate: "",
        lines: [line()],
        tax_minor: null,
        tax_back: false,
        total_minor: null,
        paid: false,
        amount_minor: null,
        method: "",
        reference: "",
        paid_on: today(),
        carried: false,
        carried_by: "",
        warehouse_id: o.warehouses[0]?.value ?? "",
        notes: "",
        details: {},
      }}
    />
  );
}
