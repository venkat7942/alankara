import { notFound } from "next/navigation";
import ActionForm, { type Field } from "@/components/ActionForm";
import { today } from "@/components/options";
import { shipmentHeader } from "@/components/shipmentFields";
import { day, Documents, Facts, Head, kinds, money, Section, Steps, Table, words } from "@/components/ui";
import Upload from "@/components/Upload";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export default async function Shipment({ params }: { params: Promise<{ id: string }> }) {
  const actor = await supplierPage(),
    { id } = await params,
    d = await read(actor, async (tx) => {
      const h = await base.find(tx, "shipments", { id });
      return (
        h && {
          h,
          lines: await views.shipmentLines(tx, id),
          docs: await base.list(
            tx,
            "documents",
            { owner_type: "shipment", owner_id: id, uploaded: true },
            "created_at",
          ),
          costs: await base.list(tx, "shipment_costs", { shipment_id: id, voided: false }, "created_at"),
        }
      );
    });
  if (!d) notFound();
  const { h } = d,
    note: Field[] = [{ name: "note", label: "Note (optional)", type: "textarea" }],
    has = (k: string) => d.docs.some((x) => x.kind === k),
    missing = [
      !h.carrier && "carrier",
      !(h.tracking_number || h.airway_bill) && "tracking number or airway bill",
      !has("commercial_invoice") && "commercial invoice",
      !has("packing_list") && "packing list",
    ].filter(Boolean);
  return (
    <div className="stack wide">
      <Head title={h.number} back={["/supplier/shipments", "Shipments"]} status={h.status} />
      <Steps
        all={["preparing", "dispatched", "in_transit", "customs_clearance", "released", "delivered", "inspected"]}
        at={h.status}
      />
      {h.status === "preparing" && missing.length > 0 && <p>Before you dispatch, add: {missing.join(", ")}.</p>}
      <div className="row">
        {h.status === "preparing" && (
          <>
            <ActionForm
              path={`/shipments/${id}/status`}
              label="Mark dispatched"
              body={{ status: "dispatched" }}
              fields={note}
            />
            <ActionForm
              path={`/shipments/${id}/status`}
              label="Cancel shipment"
              tone="danger"
              body={{ status: "cancelled" }}
              confirm={{ title: `Cancel shipment ${h.number}?`, text: "This cannot be undone.", keep: "Keep shipment" }}
            />
          </>
        )}
        {h.status === "dispatched" && (
          <ActionForm path={`/shipments/${id}/status`} label="Mark in transit" body={{ status: "in_transit" }} />
        )}
        {!["inspected", "cancelled", "delivered"].includes(h.status) && (
          <ActionForm
            path={`/shipments/${id}`}
            method="PUT"
            label="Edit details"
            submit="Save"
            fields={shipmentHeader(h)}
          />
        )}
      </div>
      <Facts
        items={[
          ["From", `${h.origin} ${h.origin_country}`],
          ["Carrier", h.carrier],
          ["Tracking number", h.tracking_number],
          ["Airway bill", h.airway_bill],
          ["Cartons", h.cartons],
          ["Weight", h.weight_g ? `${(h.weight_g / 1000).toFixed(1)} kg` : ""],
          ["Expected", day(h.expected_at)],
        ]}
      />
      <Section title="Goods">
        <Table
          rows={d.lines}
          id={(l) => l.id}
          empty=""
          columns={[
            { label: "Product", cell: (l) => l.description },
            { label: "Order", cell: (l) => l.order_number },
            { label: "Shipped", right: true, cell: (l) => l.quantity },
            { label: "Counted by us", right: true, cell: (l) => l.received },
          ]}
        />
      </Section>
      <div className="cols">
        <Section title="Documents">
          <Documents rows={d.docs} mine={h.status === "preparing" ? actor.userId : null} />
          <Upload
            ownerType="shipment"
            ownerId={id}
            kinds={kinds("commercial_invoice", "packing_list", "airway_bill", "customs", "certificate", "other")}
          />
        </Section>
        <Section title="Shipping charges you paid">
          <Table
            rows={d.costs}
            id={(c) => c.id}
            empty="None added."
            columns={[
              { label: "Charge", cell: (c) => words(c.type) },
              { label: "Amount", right: true, cell: (c) => money(c.amount_minor, c.currency) },
            ]}
          />
          {!["inspected", "cancelled"].includes(h.status) && (
            <ActionForm
              path={`/shipments/${id}/costs`}
              label="Add a charge"
              body={{ allocation: "quantity" }}
              fields={[
                {
                  name: "type",
                  label: "Type",
                  type: "select",
                  options: ["freight", "insurance", "packaging", "other"].map((v) => ({ value: v, label: words(v) })),
                  required: true,
                },
                {
                  name: "currency",
                  label: "Currency",
                  type: "select",
                  options: [
                    { value: "INR", label: "INR" },
                    { value: "USD", label: "USD" },
                  ],
                  value: "INR",
                  required: true,
                },
                { name: "amount_minor", label: "Amount", type: "money", required: true },
                { name: "cost_date", label: "Date", type: "date", value: today(), required: true },
                { name: "description", label: "Description" },
              ]}
            />
          )}
        </Section>
      </div>
    </div>
  );
}
