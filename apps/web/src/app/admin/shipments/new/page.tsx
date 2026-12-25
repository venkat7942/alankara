import Link from "next/link";
import { api } from "@/client/api";
import { draftOf } from "@/client/drafts";
import { staffPage } from "@/client/session";
import { choices } from "@/components/options";
import { Head, one, type Search } from "@/components/ui";
import ShipmentForm from "../ShipmentForm";

export const metadata = { title: "New shipment" };
export default async function NewShipment({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    [ready, o, config, draft] = await Promise.all([
      api.get("/shippable-lines"),
      choices(),
      api.get("/config/:entity", { entity: "shipment" }),
      draftOf(s),
    ]);
  if (!ready.length)
    return (
      <div className="stack">
        <Head title="New shipment" back={["/admin/shipments", "Inbound shipments"]} />
        <p>No order is ready to ship. A shipment can start once an order is marked as ready to ship.</p>
        <div>
          <Link className="btn" href="/admin/purchase-orders?status=open">
            See orders in progress
          </Link>
        </div>
      </div>
    );
  // From one order: only its lines are filled in, and other orders of that supplier can still be added.
  const order = one(s, "order"),
    mine = ready.filter((r) => r.purchase_order_id === order),
    ids = [...new Set(ready.map((r) => r.supplier_id))],
    supplier_id = mine[0]?.supplier_id ?? (ids.length === 1 ? ids[0]! : "");
  return (
    <ShipmentForm
      draft={draft}
      config={config}
      ready={ready}
      suppliers={ids.map((id) => ({ value: id, label: o.suppliers.find((x) => x.id === id)?.name ?? "" }))}
      first={{
        supplier_id,
        units: mine.length
          ? Object.fromEntries(
              ready
                .filter((r) => r.supplier_id === supplier_id)
                .map((r) => [r.id, r.purchase_order_id === order ? r.left : 0]),
            )
          : {},
        carried: false,
        carried_by: "",
        origin: "",
        origin_country: "IN",
        carrier: "",
        tracking_number: "",
        airway_bill: "",
        customs_classification: "",
        expected_at: "",
        cartons: null,
        weight_g: null,
        details: {},
      }}
    />
  );
}
