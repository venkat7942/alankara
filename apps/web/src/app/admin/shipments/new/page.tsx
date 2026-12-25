import ActionForm from "@/components/ActionForm";
import { choices } from "@/components/options";
import { shipmentHeader, shipmentLines } from "@/components/shipmentFields";
import { Head } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "New shipment" };
export default async function NewShipment() {
  await staffPage();
  const [rows, { suppliers }] = await Promise.all([api.get("/shippable-lines"), choices()]);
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
