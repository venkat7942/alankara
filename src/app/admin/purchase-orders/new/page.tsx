import ActionForm from "@/components/ActionForm";
import { buyableSuppliers, currencies, variants, warehouses } from "@/components/options";
import { purchaseOrderFields } from "@/components/purchaseOrderFields";
import { Head, money, one, Section, Table, usd, type Search } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "New purchase order" };
export default async function NewOrder({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams;
  const o = {
    suppliers: await buyableSuppliers(actor),
    warehouses: await warehouses(actor),
    currencies: await currencies(actor),
    products: await variants(actor),
  };
  const { requisition, costs } = await read(actor, async (tx) => ({
    requisition: /^[0-9a-f-]{36}$/i.test(one(s, "requisition"))
      ? await base.find(tx, "requisitions", { id: one(s, "requisition"), status: "approved" })
      : null,
    costs: await views.supplierPrices(tx, {}),
  }));
  const variant = requisition?.variant_id ?? one(s, "variant"),
    known = costs.find((c) => c.variant_id === variant),
    cost = Number(one(s, "cost")) || known?.unit_cost_minor;
  const lines = variant
    ? [
        {
          variant_id: variant,
          quantity: requisition?.quantity ?? (Number(one(s, "quantity")) || known?.moq || 1),
          ...(cost ? { unit_cost_minor: cost } : {}),
        } as never,
      ]
    : [];
  return (
    <div className="stack wide">
      <Head title="New purchase order" back={["/admin/purchase-orders", "Purchase orders"]} />
      {!o.suppliers.length && <p className="error">Approve a supplier first.</p>}
      <ActionForm
        open
        path="/purchase-orders"
        label="Order details"
        submit="Save draft"
        go="/admin/purchase-orders/{id}"
        body={{ requisition_ids: requisition ? [requisition.id] : [] }}
        fields={purchaseOrderFields(
          o,
          { supplier_id: one(s, "supplier") || known?.supplier_id, currency: one(s, "currency") || known?.currency },
          lines,
        )}
      />
      <Section title="Agreed supplier costs">
        <Table
          rows={costs}
          id={(c) => c.supplier_id + c.variant_id}
          empty="Costs appear here after you approve proposals."
          columns={[
            { label: "Product", cell: (c) => `${c.sku}, ${c.name}` },
            { label: "Supplier", cell: (c) => c.supplier_name },
            { label: "Cost", right: true, cell: (c) => money(c.unit_cost_minor, c.currency) },
            { label: "About", right: true, cell: (c) => usd(c.usd) },
            { label: "Minimum", right: true, cell: (c) => c.moq },
          ]}
        />
      </Section>
    </div>
  );
}
