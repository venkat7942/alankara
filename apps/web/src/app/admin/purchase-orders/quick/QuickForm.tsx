"use client";
import type { Answer } from "@alankara/shared/dto/answers";
import { goodsTotal } from "@alankara/shared/utilities/buying";
import { formatMoney } from "@alankara/shared/utilities/money";
import { detailProblems } from "@/components/details";
import { detailsStep } from "@/components/detailsStep";
import DraftSteps, { type Problem } from "@/components/DraftSteps";
import { Num, Pick, Text, Tick } from "@/components/inputs";
import LineEditor, { lineFacts, lineProblems, type Known } from "@/components/LineEditor";
import type { QuickData } from "./data";

type Option = { value: string; label: string };
export default function QuickForm({
  first,
  draft,
  config,
  suppliers,
  currencies,
  warehouses,
  known,
  costs,
  rates,
}: {
  first: QuickData;
  draft: Answer<"/drafts/:id"> | null;
  config: Answer<"/config/:entity">;
  suppliers: Option[];
  currencies: Option[];
  warehouses: Option[];
  known: Known[];
  costs: { supplier_id: string; variant_id: string; currency: string; unit_cost_minor: number }[];
  /** Currencies with an exchange rate in Settings. */
  rates: string[];
}) {
  const shop = (d: QuickData) => suppliers.find((s) => s.value === d.supplier_id)?.label ?? d.shop.name,
    sum = (d: QuickData) => goodsTotal(d.lines) + (d.tax_minor ?? 0),
    needsRate = (d: QuickData) => d.currency !== "USD" && !rates.includes(d.currency);
  const problems = (d: QuickData): Problem[] => {
    const p = (step: string, field: string, label: string, message: string, severity?: "warning"): Problem => ({
      step,
      field,
      label,
      message,
      severity,
    });
    return [
      ...(shop(d).trim() ? [] : [p("shop", "shop.name", "Shop", "Choose a supplier or write the shop's name.")]),
      ...(d.invoice_date ? [] : [p("bill", "invoice_date", "Bill date", "Enter the date on the bill.")]),
      ...(d.invoice_number.trim()
        ? []
        : [
            p("bill", "invoice_number", "Bill number", "Without it, the purchase gets a number of its own.", "warning"),
          ]),
      ...(needsRate(d) && !d.fx_rate.trim()
        ? [
            p(
              "bill",
              "fx_rate",
              "Exchange rate",
              `There is no rate for ${d.currency} in Settings. Enter the one you paid.`,
            ),
          ]
        : []),
      ...lineProblems("goods", d.lines, true),
      ...(d.total_minor === null
        ? [
            p(
              "check",
              "total_minor",
              "Total on the bill",
              "Enter the total printed on the bill, so it can be compared.",
            ),
          ]
        : d.total_minor !== sum(d)
          ? [
              p(
                "check",
                "total_minor",
                "Total on the bill",
                `The products and tax come to ${formatMoney(sum(d), d.currency)}, and the bill says ${formatMoney(d.total_minor, d.currency)}. Correct a line, the tax or the total.`,
              ),
            ]
          : []),
      ...(d.paid
        ? [
            ...(d.amount_minor ? [] : [p("payment", "payment.amount_minor", "Amount paid", "Enter what you paid.")]),
            ...(d.amount_minor && d.amount_minor > sum(d)
              ? [p("payment", "payment.amount_minor", "Amount paid", "This is more than the bill.")]
              : []),
            ...(d.method.trim() ? [] : [p("payment", "payment.method", "How you paid", "Enter how you paid.")]),
            ...(d.reference.trim()
              ? []
              : [p("payment", "payment.reference", "Reference", "Enter the UPI, card or receipt reference.")]),
            ...(d.paid_on ? [] : [p("payment", "payment.paid_on", "Paid on", "Enter the day you paid.")]),
          ]
        : []),
      ...(d.warehouse_id ? [] : [p("goods_way", "warehouse_id", "Warehouse", "Choose where the goods go.")]),
      ...(d.carried && !d.carried_by.trim()
        ? [p("goods_way", "carried_by", "Who carries it", "Write who brings the goods.")]
        : []),
      ...detailProblems("details", config.fields, d.details),
    ];
  };
  return (
    <DraftSteps<QuickData>
      kind="quick_purchase"
      heading="Quick purchase"
      first={first}
      draft={draft}
      title={(d) => (shop(d) ? `Purchase at ${shop(d)}` : "Quick purchase")}
      problems={problems}
      back={["/admin/purchase-orders", "Purchase orders"]}
      fileKinds={[
        { value: "invoice", label: "Photo or PDF of the bill" },
        { value: "other", label: "Something else" },
      ]}
      stepOf={(p) =>
        /^(shop|supplier)/.test(p)
          ? "shop"
          : /^(invoice|currency|fx)/.test(p)
            ? "bill"
            : p.startsWith("lines")
              ? "goods"
              : /^(tax|total)/.test(p)
                ? "check"
                : p.startsWith("payment")
                  ? "payment"
                  : p.startsWith("details")
                    ? "details"
                    : "goods_way"
      }
      finish={{
        label: "Save purchase",
        method: "POST",
        path: "/quick-purchases",
        body: (d) => ({
          supplier_id: d.supplier_id || null,
          shop: d.supplier_id ? null : d.shop,
          warehouse_id: d.warehouse_id,
          currency: d.currency,
          fx_rate: d.fx_rate,
          invoice_number: d.invoice_number,
          invoice_date: d.invoice_date,
          lines: d.lines.map(({ variant_id, name, quantity, unit_cost_minor }) => ({
            variant_id,
            name,
            quantity,
            unit_cost_minor,
            category_id: null,
          })),
          tax_cost_minor: d.tax_back ? 0 : (d.tax_minor ?? 0),
          tax_recoverable_minor: d.tax_back ? (d.tax_minor ?? 0) : 0,
          total_minor: d.total_minor,
          payment: d.paid
            ? { amount_minor: d.amount_minor, method: d.method, reference: d.reference, paid_on: d.paid_on }
            : null,
          carried_by: d.carried ? d.carried_by : "",
          notes: d.notes,
          details: d.details,
        }),
        go: (r) => `/admin/purchase-orders/${r.id}`,
      }}
      steps={[
        {
          key: "shop",
          label: "Shop",
          body: ({ data: d, set, errors }) => (
            <div className="stack">
              <div className="fields">
                <Pick
                  name="supplier_id"
                  label="Where did you buy it?"
                  value={d.supplier_id}
                  change={(supplier_id) => set({ supplier_id })}
                  options={suppliers}
                  empty="A new shop"
                  error={errors.supplier_id}
                />
              </div>
              {!d.supplier_id && (
                <div className="fields">
                  <Text
                    name="shop.name"
                    label="Shop's name"
                    required
                    value={d.shop.name}
                    change={(name) => set({ shop: { ...d.shop, name } })}
                    error={errors["shop.name"]}
                    max={200}
                    help="It is added to your suppliers. No email or sign-in is needed."
                  />
                  <Text
                    name="shop.place"
                    label="City or market"
                    value={d.shop.place}
                    change={(place) => set({ shop: { ...d.shop, place } })}
                    error={errors["shop.place"]}
                    max={100}
                  />
                  <Text
                    name="shop.phone"
                    label="Phone"
                    type="tel"
                    value={d.shop.phone}
                    change={(phone) => set({ shop: { ...d.shop, phone } })}
                    error={errors["shop.phone"]}
                    max={40}
                  />
                </div>
              )}
            </div>
          ),
          facts: (d) => [
            [d.supplier_id ? "Supplier" : "New shop", shop(d)],
            ["City or market", d.supplier_id ? "" : d.shop.place],
            ["Phone", d.supplier_id ? "" : d.shop.phone],
          ],
        },
        {
          key: "bill",
          label: "Bill",
          body: ({ data: d, set, errors, files }) => (
            <div className="stack">
              <div className="fields">
                <Text
                  name="invoice_number"
                  label="Bill number"
                  value={d.invoice_number}
                  change={(invoice_number) => set({ invoice_number })}
                  error={errors.invoice_number}
                  max={60}
                />
                <Text
                  name="invoice_date"
                  label="Bill date"
                  type="date"
                  required
                  value={d.invoice_date}
                  change={(invoice_date) => set({ invoice_date })}
                  error={errors.invoice_date}
                />
                <Pick
                  name="currency"
                  label="Currency"
                  value={d.currency}
                  change={(currency) => set({ currency })}
                  options={currencies}
                  error={errors.currency}
                />
                {d.currency !== "USD" && (
                  <Text
                    name="fx_rate"
                    label="Exchange rate you got"
                    required={needsRate(d)}
                    value={d.fx_rate}
                    change={(fx_rate) => set({ fx_rate: fx_rate.trim() })}
                    placeholder="0.0119"
                    error={errors.fx_rate}
                    help={`US dollars for one ${d.currency}. ${needsRate(d) ? "" : "Left empty, the rate in Settings is used."}`}
                  />
                )}
              </div>
              <h3>Photo or PDF of the bill</h3>
              {files}
            </div>
          ),
          facts: (d) => [
            ["Bill number", d.invoice_number],
            ["Bill date", d.invoice_date],
            ["Currency", d.currency],
            ["Exchange rate", d.fx_rate],
          ],
        },
        {
          key: "goods",
          label: "Products",
          body: ({ data: d, set, errors }) => (
            <LineEditor
              lines={d.lines}
              change={(lines) => set({ lines })}
              known={known}
              currency={d.currency}
              errors={errors}
              allowNew
              costOf={(v) =>
                costs.find((c) => c.variant_id === v && c.supplier_id === d.supplier_id && c.currency === d.currency)
                  ?.unit_cost_minor
              }
            />
          ),
          facts: (d) => lineFacts(d.lines, d.currency),
        },
        {
          key: "check",
          label: "Tax and total",
          body: ({ data: d, set, errors }) => (
            <div className="stack">
              <div className="fields">
                <Num
                  name="tax_minor"
                  label={`GST on the bill, ${d.currency}`}
                  money
                  value={d.tax_minor}
                  change={(tax_minor) => set({ tax_minor })}
                  error={errors.tax_cost_minor ?? errors.tax_recoverable_minor}
                  help="Leave it empty when the prices include it or there is none."
                />
                <Num
                  name="total_minor"
                  label={`Total on the bill, ${d.currency}`}
                  money
                  required
                  value={d.total_minor}
                  change={(total_minor) => set({ total_minor })}
                  error={errors.total_minor}
                />
              </div>
              {Boolean(d.tax_minor) && (
                <Tick
                  name="tax_back"
                  label="I can claim this GST back"
                  value={d.tax_back}
                  change={(tax_back) => set({ tax_back })}
                  help={
                    d.tax_back
                      ? "It is kept apart and does not raise the cost of the products."
                      : "It becomes part of what each product cost you."
                  }
                />
              )}
              <dl className="facts">
                <div>
                  <dt>Products</dt>
                  <dd>{formatMoney(goodsTotal(d.lines), d.currency)}</dd>
                </div>
                <div>
                  <dt>GST</dt>
                  <dd>{formatMoney(d.tax_minor ?? 0, d.currency)}</dd>
                </div>
                <div>
                  <dt>Together</dt>
                  <dd>{formatMoney(sum(d), d.currency)}</dd>
                </div>
              </dl>
              {d.total_minor !== null && d.total_minor === sum(d) && <p className="good">This agrees with the bill.</p>}
              {d.total_minor !== null && d.total_minor !== sum(d) && (
                <p className="error">
                  The bill says {formatMoney(d.total_minor, d.currency)}. That is{" "}
                  {formatMoney(Math.abs(d.total_minor - sum(d)), d.currency)} {d.total_minor > sum(d) ? "more" : "less"}{" "}
                  than the products and GST you entered.
                </p>
              )}
            </div>
          ),
          facts: (d) => [
            ["Products", goodsTotal(d.lines) ? formatMoney(goodsTotal(d.lines), d.currency) : ""],
            [
              d.tax_back ? "GST to claim back" : "GST in the cost",
              d.tax_minor ? formatMoney(d.tax_minor, d.currency) : "",
            ],
            ["Total on the bill", d.total_minor === null ? "" : formatMoney(d.total_minor, d.currency)],
          ],
        },
        {
          key: "payment",
          label: "Payment",
          body: ({ data: d, set, errors }) => (
            <div className="stack">
              <Tick
                name="paid"
                label="I already paid"
                value={d.paid}
                change={(paid) =>
                  set({ paid, ...(paid && d.amount_minor === null && { amount_minor: sum(d) || null }) })
                }
                help="This only writes the payment down. No money is moved."
              />
              {d.paid ? (
                <div className="fields">
                  <Num
                    name="payment.amount_minor"
                    label={`Amount, ${d.currency}`}
                    money
                    required
                    value={d.amount_minor}
                    change={(amount_minor) => set({ amount_minor })}
                    error={errors["payment.amount_minor"]}
                  />
                  <Text
                    name="payment.method"
                    label="How you paid"
                    required
                    value={d.method}
                    change={(method) => set({ method })}
                    list={config.lists.filter((l) => l.list === "payment_method").map((l) => l.label)}
                    error={errors["payment.method"]}
                    max={100}
                  />
                  <Text
                    name="payment.reference"
                    label="Reference"
                    required
                    value={d.reference}
                    change={(reference) => set({ reference })}
                    error={errors["payment.reference"]}
                    help="The UPI, card or receipt number."
                    max={200}
                  />
                  <Text
                    name="payment.paid_on"
                    label="Paid on"
                    type="date"
                    required
                    value={d.paid_on}
                    change={(paid_on) => set({ paid_on })}
                    error={errors["payment.paid_on"]}
                  />
                </div>
              ) : (
                <p className="soft">The bill stays open, and you can record the payment on it later.</p>
              )}
            </div>
          ),
          facts: (d) =>
            d.paid
              ? [
                  ["Paid", d.amount_minor ? formatMoney(d.amount_minor, d.currency) : ""],
                  ["How", d.method],
                  ["Reference", d.reference],
                  ["On", d.paid_on],
                ]
              : [["Paid", "Not yet"]],
        },
        {
          key: "goods_way",
          label: "Bringing it home",
          body: ({ data: d, set, errors }) => (
            <div className="stack">
              <div className="fields">
                <Pick
                  name="warehouse_id"
                  label="The goods go to"
                  value={d.warehouse_id}
                  change={(warehouse_id) => set({ warehouse_id })}
                  options={warehouses}
                  error={errors.warehouse_id}
                />
              </div>
              <Tick
                name="carried"
                label="Someone brings them in their luggage"
                value={d.carried}
                change={(carried) => set({ carried })}
                help={
                  d.carried
                    ? "A shipment is made at once. It needs no carrier, and it still needs the import check before it can be received."
                    : "Make a shipment later, when you know how they travel."
                }
              />
              <div className="fields">
                {d.carried && (
                  <Text
                    name="carried_by"
                    label="Who carries it"
                    required
                    value={d.carried_by}
                    change={(carried_by) => set({ carried_by })}
                    error={errors.carried_by}
                    max={100}
                  />
                )}
                <Text name="notes" label="Notes" long value={d.notes} change={(notes) => set({ notes })} />
              </div>
            </div>
          ),
          facts: (d) => [
            ["Goes to", warehouses.find((w) => w.value === d.warehouse_id)?.label],
            ["Travels", d.carried ? `With ${d.carried_by}` : "Shipment to be made later"],
            ["Notes", d.notes],
          ],
        },
        ...detailsStep<QuickData>(config),
      ]}
    />
  );
}
