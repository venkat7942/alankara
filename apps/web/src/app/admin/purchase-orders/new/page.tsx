import { api } from "@/client/api";
import { draftOf } from "@/client/drafts";
import { staffPage } from "@/client/session";
import { line } from "@/components/lines";
import { choices } from "@/components/options";
import { one, type Search } from "@/components/ui";
import OrderForm from "../OrderForm";
import { term } from "../data";

export const metadata = { title: "New purchase order" };
/** Starts empty, or from a product, a supplier, a chosen quote or an approved request. */
export default async function NewOrder({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams;
  const [o, requisitions, costs, config, draft] = await Promise.all([
    choices(),
    api.get("/requisitions", { query: { status: "approved" } }),
    api.get("/supplier-prices"),
    api.get("/config/:entity", { entity: "purchase_order" }),
    draftOf(s),
  ]);
  const requisition = requisitions.find((r) => r.id === one(s, "requisition")),
    asked = requisition?.variant_id ?? one(s, "variant"),
    wanted = o.variants.filter((v) => v.value === asked || (one(s, "product") && v.product_id === one(s, "product"))),
    from = (v: string) =>
      costs.find((c) => c.variant_id === v && (!one(s, "supplier") || c.supplier_id === one(s, "supplier"))),
    known = wanted.map((v) => from(v.value)).find(Boolean);
  const lines = wanted.map((v) =>
    line({
      variant_id: v.value,
      name: v.label,
      quantity: requisition?.quantity ?? (Number(one(s, "quantity")) || from(v.value)?.moq || 1),
      unit_cost_minor: Number(one(s, "cost")) || from(v.value)?.unit_cost_minor || null,
    }),
  );
  return (
    <OrderForm
      draft={draft}
      config={config}
      suppliers={o.buyable}
      currencies={o.currencies}
      warehouses={o.warehouses}
      known={o.variants.map((v) => ({ id: v.value, label: v.label }))}
      costs={costs}
      first={{
        supplier_id: one(s, "supplier") || known?.supplier_id || "",
        warehouse_id: o.warehouses[0]?.value ?? "",
        currency: one(s, "currency") || known?.currency || "INR",
        expected_ship_date: "",
        incoterm: "",
        lines: lines.length ? lines : [line()],
        tax_cost_minor: null,
        tax_recoverable_minor: null,
        terms: [term("confirmed", 30), term("inspected", 70)],
        notes: "",
        details: {},
        requisition_ids: requisition ? [requisition.id] : [],
      }}
    />
  );
}
