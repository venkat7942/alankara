import { redirect } from "next/navigation";
import type { Values } from "@alankara/shared/utilities/fields";
import { api } from "@/client/api";
import { draftOf } from "@/client/drafts";
import { staffPage } from "@/client/session";
import { line } from "@/components/lines";
import { choices } from "@/components/options";
import type { Search } from "@/components/ui";
import OrderForm from "../../OrderForm";
import { term } from "../../data";

export const metadata = { title: "Change a purchase order" };
export default async function EditOrder({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  await staffPage();
  const { id } = await params,
    [p, o, costs, config, draft] = await Promise.all([
      api.get("/purchase-orders/:id", { id }),
      choices(),
      api.get("/supplier-prices"),
      api.get("/config/:entity", { entity: "purchase_order" }),
      draftOf(await searchParams),
    ]);
  // Only a draft can change. Anything later is an agreement with the supplier.
  if (p.status !== "draft") redirect(`/admin/purchase-orders/${id}`);
  return (
    <OrderForm
      id={id}
      number={p.number}
      draft={draft}
      config={config}
      suppliers={o.buyable}
      currencies={o.currencies}
      warehouses={o.warehouses}
      known={o.variants.map((v) => ({ id: v.value, label: v.label }))}
      costs={costs}
      first={{
        record: id,
        supplier_id: p.supplier_id,
        warehouse_id: p.warehouse_id,
        currency: p.currency,
        expected_ship_date: p.expected_ship_date ?? "",
        incoterm: p.incoterm,
        lines: p.lines.map((l) =>
          line({
            variant_id: l.variant_id,
            name: o.variants.find((v) => v.value === l.variant_id)?.label ?? l.description,
            quantity: l.quantity,
            unit_cost_minor: l.unit_cost_minor,
          }),
        ),
        tax_cost_minor: p.tax_cost_minor || null,
        tax_recoverable_minor: p.tax_recoverable_minor || null,
        terms: p.schedule.length
          ? p.schedule.map((t) => term(t.due_when, t.percent_bp / 100, t.due_on ?? ""))
          : p.advance_bp
            ? [term("confirmed", p.advance_bp / 100), term("inspected", 100 - p.advance_bp / 100)]
            : [],
        notes: p.notes,
        details: p.details as Values,
        requisition_ids: [],
      }}
    />
  );
}
