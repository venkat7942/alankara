"use client";
import type { Answer } from "@alankara/shared/dto/answers";
import { detailProblems } from "@/components/details";
import { detailsStep } from "@/components/detailsStep";
import DraftSteps, { type Problem } from "@/components/DraftSteps";
import { Num, Pick, Text, Tick } from "@/components/inputs";
import type { ShipmentData } from "./data";

export default function ShipmentForm({
  first,
  draft,
  config,
  ready,
  suppliers,
}: {
  first: ShipmentData;
  draft: Answer<"/drafts/:id"> | null;
  config: Answer<"/config/:entity">;
  ready: Answer<"/shippable-lines">;
  suppliers: { value: string; label: string }[];
}) {
  const lines = (d: ShipmentData) => ready.filter((r) => r.supplier_id === d.supplier_id),
    // Untouched lines travel whole.
    units = (d: ShipmentData, l: { id: string; left: number }) => (l.id in d.units ? (d.units[l.id] ?? 0) : l.left),
    packed = (d: ShipmentData) => lines(d).filter((l) => units(d, l) > 0);
  const problems = (d: ShipmentData): Problem[] => [
    ...(d.supplier_id
      ? []
      : [{ step: "goods", field: "supplier_id", label: "Supplier", message: "Choose whose goods travel." }]),
    ...(d.supplier_id && !packed(d).length
      ? [
          {
            step: "goods",
            field: "lines.0.quantity",
            label: "Products",
            message: "Enter the units of at least one product.",
          },
        ]
      : []),
    ...lines(d).flatMap((l, i) =>
      units(d, l) > l.left
        ? [
            {
              step: "goods",
              field: `lines.${i}.quantity`,
              label: l.description,
              message: `Only ${l.left} are left to ship.`,
            },
          ]
        : [],
    ),
    ...(d.carried && !d.carried_by.trim()
      ? [{ step: "travel", field: "carried_by", label: "Who carries it", message: "Write who brings the goods." }]
      : []),
    ...(!d.carried && !(d.carrier && (d.tracking_number || d.airway_bill))
      ? [
          {
            step: "travel",
            field: d.carrier ? "tracking_number" : "carrier",
            label: "Carrier and number",
            message: "You can add these later. They are needed before it can leave.",
            severity: "warning" as const,
          },
        ]
      : []),
    ...(/^[A-Z]{2}$/.test(d.origin_country)
      ? []
      : [{ step: "travel", field: "origin_country", label: "Country", message: "Use two letters, such as IN." }]),
    ...detailProblems("details", config.fields, d.details),
  ];
  return (
    <DraftSteps<ShipmentData>
      kind="shipment"
      heading="New shipment"
      first={first}
      draft={draft}
      title={(d) => {
        const name = suppliers.find((s) => s.value === d.supplier_id)?.label;
        return name ? `Shipment from ${name}` : "New shipment";
      }}
      problems={problems}
      back={["/admin/shipments", "Inbound shipments"]}
      stepOf={(p) =>
        p.startsWith("lines") || p === "supplier_id"
          ? "goods"
          : /^(cartons|weight)/.test(p)
            ? "parcels"
            : p.startsWith("details")
              ? "details"
              : "travel"
      }
      finish={{
        label: "Make the shipment",
        method: "POST",
        path: "/shipments",
        body: (d) => ({
          lines: packed(d).map((l) => ({ po_line_id: l.id, quantity: units(d, l) })),
          carried_by: d.carried ? d.carried_by : "",
          origin: d.origin,
          origin_country: d.origin_country,
          carrier: d.carried ? "" : d.carrier,
          tracking_number: d.carried ? "" : d.tracking_number,
          airway_bill: d.carried ? "" : d.airway_bill,
          customs_classification: d.customs_classification,
          expected_at: d.expected_at || null,
          cartons: d.cartons ?? 0,
          weight_g: d.weight_g ?? 0,
          details: d.details,
        }),
        go: (r) => `/admin/shipments/${r.id}`,
      }}
      steps={[
        {
          key: "goods",
          label: "Products",
          body: ({ data: d, set, errors }) => (
            <div className="stack">
              <div className="fields">
                <Pick
                  name="supplier_id"
                  label="From supplier"
                  required
                  value={d.supplier_id}
                  change={(supplier_id) => set({ supplier_id, units: {} })}
                  options={suppliers}
                  empty="Choose"
                  error={errors.supplier_id}
                  help="Only suppliers with an order that is ready to ship."
                />
              </div>
              {lines(d).map((l, i) => (
                <div key={l.id} className="line goods">
                  <span className="what">
                    {l.description}{" "}
                    <span className="soft">
                      {l.number}, {l.left} left to ship
                    </span>
                  </span>
                  <Num
                    name={`lines.${i}.quantity`}
                    label="Units in this shipment"
                    value={units(d, l)}
                    change={(v) => set({ units: { ...d.units, [l.id]: v } })}
                    error={errors[`lines.${i}.quantity`]}
                  />
                </div>
              ))}
            </div>
          ),
          facts: (d) => packed(d).map((l) => [l.description, `${units(d, l)} of ${l.number}`]),
        },
        {
          key: "travel",
          label: "How it travels",
          body: ({ data: d, set, errors }) => {
            const text = (
              name: "origin" | "carrier" | "tracking_number" | "airway_bill" | "customs_classification",
              label: string,
              help?: string,
            ) => (
              <Text
                key={name}
                name={name}
                label={label}
                value={d[name]}
                change={(v) => set({ [name]: v })}
                error={errors[name]}
                help={help}
              />
            );
            return (
              <div className="stack">
                <Tick
                  name="carried"
                  label="Someone brings it in their luggage"
                  value={d.carried}
                  change={(carried) => set({ carried })}
                  help={
                    d.carried ? "It needs no carrier or papers from one. The import check is still needed." : undefined
                  }
                />
                <div className="fields">
                  {d.carried ? (
                    <Text
                      name="carried_by"
                      label="Who carries it"
                      required
                      value={d.carried_by}
                      change={(carried_by) => set({ carried_by })}
                      error={errors.carried_by}
                      max={100}
                    />
                  ) : (
                    [
                      text("carrier", "Carrier"),
                      text("tracking_number", "Tracking number"),
                      text("airway_bill", "Airway bill"),
                    ]
                  )}
                  {text("origin", "Leaves from")}
                  <Text
                    name="origin_country"
                    label="Country, two letters"
                    value={d.origin_country}
                    max={2}
                    change={(v) => set({ origin_country: v.toUpperCase() })}
                    error={errors.origin_country}
                  />
                  <Text
                    name="expected_at"
                    label="Expected arrival"
                    type="date"
                    value={d.expected_at}
                    change={(expected_at) => set({ expected_at })}
                    error={errors.expected_at}
                  />
                  {text("customs_classification", "Customs classification")}
                </div>
              </div>
            );
          },
          facts: (d) => [
            ["Travels", d.carried ? `With ${d.carried_by}` : d.carrier],
            ["Tracking number", d.carried ? "" : d.tracking_number],
            ["Airway bill", d.carried ? "" : d.airway_bill],
            ["Leaves from", [d.origin, d.origin_country].filter(Boolean).join(", ")],
            ["Expected", d.expected_at],
            ["Customs classification", d.customs_classification],
          ],
        },
        {
          key: "parcels",
          label: "Cartons",
          optional: true,
          body: ({ data: d, set, errors }) => (
            <div className="stack">
              <div className="fields">
                <Num
                  name="cartons"
                  label="Cartons or bags"
                  value={d.cartons}
                  change={(cartons) => set({ cartons })}
                  error={errors.cartons}
                />
                <Num
                  name="weight_g"
                  label="Weight in grams"
                  value={d.weight_g}
                  change={(weight_g) => set({ weight_g })}
                  error={errors.weight_g}
                />
              </div>
              <p className="soft">You can list every carton with its own number and size on the shipment itself.</p>
            </div>
          ),
          facts: (d) => [
            ["Cartons or bags", d.cartons ? String(d.cartons) : ""],
            ["Weight", d.weight_g ? `${(d.weight_g / 1000).toFixed(1)} kg` : ""],
          ],
        },
        ...detailsStep<ShipmentData>(config),
      ]}
    />
  );
}
