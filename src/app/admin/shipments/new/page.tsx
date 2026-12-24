import ActionForm from "@/components/ActionForm";
import { shipmentHeader, shipmentLines } from "@/components/shipmentFields";
import { Head } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export const metadata = { title: "New shipment" };
export default async function NewShipment() {
  const actor = await staffPage(),
    { rows, suppliers } = await read(actor, async (tx) => ({
      rows: await views.shippable(tx),
      suppliers: await base.list(tx, "suppliers"),
    }));
  const groups = [...new Set(rows.map((r) => r.supplier_id))];
  return (
    <div className="stack wide">
      <Head title="New shipment" back={["/admin/shipments", "Inbound shipments"]} />
      {!groups.length && (
        <p>No order is ready to ship. A shipment can start once the supplier marks an order as ready.</p>
      )}
      {groups.map((g) => (
        <ActionForm
          key={g}
          path="/shipments"
          label={`From ${suppliers.find((s) => s.id === g)?.name}`}
          submit="Create shipment"
          go="/admin/shipments/{id}"
          fields={[...shipmentHeader(), shipmentLines(rows.filter((r) => r.supplier_id === g))]}
        />
      ))}
    </div>
  );
}
