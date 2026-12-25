"use client";
import type { Answer } from "@alankara/shared/dto/answers";
import { DUE, goodsTotal, INCOTERMS, MOMENTS, type Incoterm, type Moment } from "@alankara/shared/utilities/buying";
import { formatMoney } from "@alankara/shared/utilities/money";
import { detailProblems } from "@/components/details";
import { detailsStep } from "@/components/detailsStep";
import DraftSteps, { type Problem } from "@/components/DraftSteps";
import { Num, Pick, Text } from "@/components/inputs";
import LineEditor, { lineFacts, lineProblems, type Known } from "@/components/LineEditor";
import { term, type OrderData, type TermLine } from "./data";

type Option = { value: string; label: string };
const COSTS: Record<string, string> = {
  freight: "freight",
  insurance: "insurance",
  customs: "customs",
  brokerage: "customs broker",
};
const bp = (t: TermLine) => (t.percent ?? 0) * 100;
export default function OrderForm({
  first,
  draft,
  config,
  suppliers,
  currencies,
  warehouses,
  known,
  costs,
  id,
  number,
}: {
  first: OrderData;
  draft: Answer<"/drafts/:id"> | null;
  config: Answer<"/config/:entity">;
  suppliers: Option[];
  currencies: Option[];
  warehouses: Option[];
  known: Known[];
  costs: { supplier_id: string; variant_id: string; currency: string; unit_cost_minor: number; moq: number }[];
  id?: string;
  number?: string;
}) {
  const total = (d: OrderData) => goodsTotal(d.lines) + (d.tax_cost_minor ?? 0) + (d.tax_recoverable_minor ?? 0),
    supplier = (d: OrderData) => suppliers.find((s) => s.value === d.supplier_id)?.label,
    agreed = (d: OrderData, v: string) =>
      costs.find((c) => c.variant_id === v && c.supplier_id === d.supplier_id && c.currency === d.currency),
    share = (d: OrderData) => d.terms.reduce((n, t) => n + (t.percent ?? 0), 0);
  const problems = (d: OrderData): Problem[] => [
    ...(d.supplier_id
      ? []
      : [{ step: "supplier", field: "supplier_id", label: "Supplier", message: "Choose who you order from." }]),
    ...(d.warehouse_id
      ? []
      : [{ step: "supplier", field: "warehouse_id", label: "Deliver to", message: "Choose a warehouse." }]),
    ...lineProblems("products", d.lines),
    ...d.lines.flatMap((l, i): Problem[] => {
      const a = l.variant_id && agreed(d, l.variant_id);
      return a && l.quantity && l.quantity < a.moq
        ? [
            {
              step: "products",
              field: `lines.${i}.quantity`,
              label: l.name,
              message: `This supplier's minimum is ${a.moq}.`,
              severity: "warning",
            },
          ]
        : [];
    }),
    ...d.terms.flatMap((t, i): Problem[] => [
      ...(t.percent
        ? []
        : [
            {
              step: "terms",
              field: `terms.${i}.percent_bp`,
              label: `Payment ${i + 1}`,
              message: "Enter a percentage.",
            },
          ]),
      ...(t.due_when === "date" && !t.due_on
        ? [{ step: "terms", field: `terms.${i}.due_on`, label: `Payment ${i + 1}`, message: "Choose the date." }]
        : []),
    ]),
    ...(d.terms.length && share(d) !== 100
      ? [
          {
            step: "terms",
            field: "terms.0.percent_bp",
            label: "Payment schedule",
            message: `The parts come to ${share(d)}%. They must add up to 100%.`,
          },
        ]
      : []),
    ...detailProblems("details", config.fields, d.details),
  ];
  return (
    <DraftSteps<OrderData>
      kind="purchase_order"
      heading={number ? `Change ${number}` : "New purchase order"}
      first={first}
      draft={draft}
      title={(d) => number ?? (supplier(d) ? `Order from ${supplier(d)}` : "New purchase order")}
      problems={problems}
      back={id ? [`/admin/purchase-orders/${id}`, number!] : ["/admin/purchase-orders", "Purchase orders"]}
      stepOf={(p) =>
        p.startsWith("lines")
          ? "products"
          : /^(terms|tax|payment|advance)/.test(p)
            ? "terms"
            : p.startsWith("notes")
              ? "notes"
              : p.startsWith("details")
                ? "details"
                : "supplier"
      }
      finish={{
        label: id ? "Save order" : "Make the order",
        method: id ? "PUT" : "POST",
        path: id ? `/purchase-orders/${id}` : "/purchase-orders",
        body: (d) => ({
          supplier_id: d.supplier_id,
          warehouse_id: d.warehouse_id,
          currency: d.currency,
          expected_ship_date: d.expected_ship_date || null,
          incoterm: d.incoterm,
          notes: d.notes,
          payment_terms: "",
          advance_bp: 0,
          tax_cost_minor: d.tax_cost_minor ?? 0,
          tax_recoverable_minor: d.tax_recoverable_minor ?? 0,
          requisition_ids: d.requisition_ids,
          details: d.details,
          lines: d.lines.map(({ variant_id, quantity, unit_cost_minor }) => ({
            variant_id,
            quantity,
            unit_cost_minor,
          })),
          terms: d.terms.map((t) => ({
            label: "",
            due_when: t.due_when,
            due_on: t.due_when === "date" ? t.due_on : null,
            percent_bp: bp(t),
          })),
        }),
        go: (r) => `/admin/purchase-orders/${r.id}`,
      }}
      steps={[
        {
          key: "supplier",
          label: "Supplier",
          body: ({ data: d, set, errors }) => (
            <div className="fields">
              <Pick
                name="supplier_id"
                label="Supplier"
                required
                value={d.supplier_id}
                change={(supplier_id) => set({ supplier_id })}
                options={suppliers}
                empty="Choose"
                error={errors.supplier_id}
                help="Not in the list? Add the supplier first; this draft waits for you."
              />
              <Pick
                name="warehouse_id"
                label="Deliver to"
                required
                value={d.warehouse_id}
                change={(warehouse_id) => set({ warehouse_id })}
                options={warehouses}
                empty="Choose"
                error={errors.warehouse_id}
              />
              <Pick
                name="currency"
                label="Currency"
                value={d.currency}
                change={(currency) => set({ currency })}
                options={currencies}
                error={errors.currency}
              />
              <Text
                name="expected_ship_date"
                label="Ready to ship by"
                type="date"
                value={d.expected_ship_date}
                change={(expected_ship_date) => set({ expected_ship_date })}
                error={errors.expected_ship_date}
              />
              <Pick
                name="incoterm"
                label="What the price includes"
                value={d.incoterm}
                change={(incoterm) => set({ incoterm })}
                options={Object.entries(INCOTERMS).map(([value, t]) => ({ value, label: t.label }))}
                empty="Not agreed"
                error={errors.incoterm}
                help={
                  d.incoterm && INCOTERMS[d.incoterm as Incoterm].covers.length
                    ? `The price already includes ${INCOTERMS[d.incoterm as Incoterm].covers.map((c) => COSTS[c]).join(", ")}. You are warned before you add it again.`
                    : "Freight, insurance and customs are added to the shipment later."
                }
              />
            </div>
          ),
          facts: (d) => [
            ["Supplier", supplier(d)],
            ["Deliver to", warehouses.find((w) => w.value === d.warehouse_id)?.label],
            ["Currency", d.currency],
            ["Ready to ship by", d.expected_ship_date],
            ["Price includes", d.incoterm && INCOTERMS[d.incoterm as Incoterm].label],
          ],
        },
        {
          key: "products",
          label: "Products",
          body: ({ data: d, set, errors }) => (
            <>
              <LineEditor
                lines={d.lines}
                change={(lines) => set({ lines })}
                known={known}
                currency={d.currency}
                errors={errors}
                costOf={(v) => agreed(d, v)?.unit_cost_minor}
              />
              <p>
                <b>{formatMoney(goodsTotal(d.lines), d.currency)}</b> for{" "}
                {d.lines.reduce((n, l) => n + (l.quantity ?? 0), 0)} units
              </p>
            </>
          ),
          facts: (d) => lineFacts(d.lines, d.currency),
        },
        {
          key: "terms",
          label: "Tax and payment",
          body: ({ data: d, set, errors }) => {
            const put = (key: string, patch: Partial<TermLine>) =>
              set({ terms: d.terms.map((t) => (t.key === key ? { ...t, ...patch } : t)) });
            return (
              <div className="stack wide">
                <div className="fields">
                  <Num
                    name="tax_cost_minor"
                    label={`Tax you cannot claim back, ${d.currency}`}
                    money
                    value={d.tax_cost_minor}
                    change={(tax_cost_minor) => set({ tax_cost_minor })}
                    error={errors.tax_cost_minor}
                    help="It becomes part of the cost of the products."
                  />
                  <Num
                    name="tax_recoverable_minor"
                    label={`Tax you can claim back, ${d.currency}`}
                    money
                    value={d.tax_recoverable_minor}
                    change={(tax_recoverable_minor) => set({ tax_recoverable_minor })}
                    error={errors.tax_recoverable_minor}
                    help="It is kept apart from the cost."
                  />
                </div>
                <div className="stack">
                  <h3>When you pay</h3>
                  {d.terms.map((t, i) => (
                    <div key={t.key} className="line goods" role="group" aria-label={`Payment ${i + 1}`}>
                      <Num
                        name={`terms.${i}.percent_bp`}
                        label="Percent"
                        min={1}
                        value={t.percent}
                        change={(percent) => put(t.key, { percent })}
                        error={errors[`terms.${i}.percent_bp`]}
                      />
                      <Pick
                        name={`terms.${i}.due_when`}
                        label="Due"
                        value={t.due_when}
                        change={(v) => put(t.key, { due_when: v as Moment })}
                        options={MOMENTS.map((m) => ({ value: m, label: DUE[m] }))}
                      />
                      {t.due_when === "date" && (
                        <Text
                          name={`terms.${i}.due_on`}
                          label="Date"
                          type="date"
                          value={t.due_on}
                          change={(due_on) => put(t.key, { due_on })}
                          error={errors[`terms.${i}.due_on`]}
                        />
                      )}
                      <div className="field">
                        <span>Amount</span>
                        <span className="num">{formatMoney(Math.round((total(d) * bp(t)) / 10_000), d.currency)}</span>
                      </div>
                      <button
                        type="button"
                        className="link"
                        onClick={() => set({ terms: d.terms.filter((x) => x.key !== t.key) })}
                      >
                        Remove<span className="unseen"> payment {i + 1}</span>
                      </button>
                    </div>
                  ))}
                  {d.terms.length === 0 && (
                    <p className="soft">No schedule. The bill is due after the supplier&apos;s usual days.</p>
                  )}
                  <div className="row">
                    <button
                      type="button"
                      className="btn plain"
                      onClick={() =>
                        set({
                          terms: [
                            ...d.terms,
                            term(d.terms.length ? "inspected" : "confirmed", Math.max(0, 100 - share(d)) || null),
                          ],
                        })
                      }
                    >
                      Add a payment
                    </button>
                    {d.terms.length > 0 && (
                      <span className={share(d) === 100 ? "good" : "error"} role="status">
                        {share(d)}% of {formatMoney(total(d), d.currency)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          },
          facts: (d) => [
            ["Tax in the cost", d.tax_cost_minor ? formatMoney(d.tax_cost_minor, d.currency) : ""],
            ["Tax to claim back", d.tax_recoverable_minor ? formatMoney(d.tax_recoverable_minor, d.currency) : ""],
            ...d.terms.map((t): [string, string] => [
              `${t.percent ?? 0}%`,
              t.due_when === "date" ? `on ${t.due_on}` : DUE[t.due_when],
            ]),
            ["Order total", total(d) ? formatMoney(total(d), d.currency) : ""],
          ],
        },
        {
          key: "notes",
          label: "Notes",
          optional: true,
          body: ({ data: d, set, errors }) => (
            <Text
              name="notes"
              label="Notes for the supplier"
              long
              max={4000}
              value={d.notes}
              change={(notes) => set({ notes })}
              error={errors.notes}
              help="Printed on the order. Do not write your margin or selling price here."
            />
          ),
          facts: (d) => [["Notes", d.notes]],
        },
        ...detailsStep<OrderData>(config),
      ]}
    />
  );
}
