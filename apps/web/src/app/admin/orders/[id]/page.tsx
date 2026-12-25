import Link from "next/link";
import ActionForm, { type Field } from "@/components/ActionForm";
import Label from "@/components/Label";
import { options } from "@/components/options";
import { addressText, Facts, Head, money, Section, Status, Steps, Table, time, Trail, usd } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
const PATH = [
  "received",
  "payment_pending",
  "payment_confirmed",
  "picking",
  "packing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "closed",
];
const tracking = (p?: { carrier: string; tracking_number: string; tracking_url: string }): Field[] => [
  { name: "carrier", label: "Carrier", required: true, value: p?.carrier, placeholder: "USPS" },
  { name: "tracking_number", label: "Tracking number", required: true, value: p?.tracking_number },
  { name: "tracking_url", label: "Tracking link (optional)", value: p?.tracking_url, placeholder: "https://" },
];
export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  await staffPage();
  const { id } = await params;
  const [d, { connected }] = await Promise.all([api.get("/orders/:id", { id }), api.get("/settings")]);
  const o = d,
    m = (n: number) => money(n, o.currency);
  const step = (status: string, label: string, tone?: "plain") => (
    <ActionForm key={status} path={`/orders/${id}/status`} label={label} body={{ status }} tone={tone} />
  );
  const toPack = d.lines.filter((l) => l.quantity - l.cancelled - l.fulfilled > 0 && l.variant_id),
    canPack =
      ["packing", "ready_to_ship", "shipped"].includes(o.status) &&
      toPack.length > 0 &&
      !d.parcels.some((p) => p.status === "packed"),
    left = o.paid_minor - o.refunded_minor,
    practice = o.channel === "practice",
    // Who took the money, and so who gives it back.
    payer = practice ? "The practice checkout" : "Shopify",
    online = practice || o.channel === "shopify";
  return (
    <div className="stack wide">
      <Head title={o.external_name || o.number} back={["/admin/orders", "Orders"]} status={o.status} entity="order">
        {o.invoice_number && (
          <a className="btn plain" href={`/api/v1/orders/${id}/invoice`} target="_blank" rel="noopener">
            Invoice PDF
          </a>
        )}
      </Head>
      <Steps all={PATH} at={o.status} />
      {o.exception && (
        <div className="row">
          <p className="error">{o.exception}</p>
          <ActionForm path={`/orders/${id}/recheck`} label="Check again" tone="plain" />
        </div>
      )}
      {o.cancel_requested_at && o.status !== "cancelled" && (
        <div className="box stack">
          <h2>The customer asks to cancel</h2>
          <p>
            Asked {time(o.cancel_requested_at)}. {o.cancel_reason && `Reason: ${o.cancel_reason}`}
          </p>
          <p className="soft">Cancel the order below, or keep it and carry on.</p>
          <ActionForm
            path={`/orders/${id}/keep`}
            label="Keep the order"
            confirm={{
              title: "Keep this order?",
              text: "The customer sees that the order goes on. Write to them if they need a reason.",
              action: "Keep the order",
              keep: "Not now",
            }}
          />
        </div>
      )}
      <div className="row">
        {o.status === "payment_confirmed" && step("picking", "Start picking")}
        {o.status === "picking" && (
          <>
            {step("packing", "Picked, start packing")}
            {step("payment_confirmed", "Stop picking", "plain")}
            <a className="btn plain" href={`/api/v1/orders/picking-list?id=${id}`} target="_blank" rel="noopener">
              Picking list
            </a>
          </>
        )}
        {o.status === "delivered" && step("closed", "Close order")}
        {!["shipped", "delivered", "closed", "cancelled"].includes(o.status) && (
          <ActionForm
            path={`/orders/${id}/cancel`}
            label="Cancel order"
            tone="danger"
            fields={[{ name: "note", label: "Reason", type: "textarea" }]}
            confirm={{
              title: `Cancel order ${o.external_name || o.number}?`,
              text: online ? `${payer} cancels it and refunds the customer.` : "The units go back to the shelf.",
              keep: "Keep order",
            }}
            done={
              o.channel === "shopify"
                ? "Sent to Shopify. The order changes when Shopify confirms."
                : "The order is cancelled."
            }
          />
        )}
      </div>
      <Facts
        items={[
          ["Our number", o.number],
          [
            "Customer",
            <>
              {d.customer?.name}
              <br />
              {d.customer?.email}
            </>,
          ],
          [
            "Ship to",
            <span key="a" className="pre">
              {addressText(o.shipping_address)}
            </span>,
          ],
          ["Placed", time(o.placed_at)],
          [
            "Came from",
            practice ? "Website, practice checkout" : o.channel === "shopify" ? "Website, Shopify checkout" : o.channel,
          ],
          ["Shipping choice", o.shipping_method],
          ["Payment", <Status key="p" value={o.payment_status} />],
          ["Fulfillment", <Status key="f" value={o.fulfillment_status} />],
          ["Return", o.return_status === "none" ? "" : <Status key="r" value={o.return_status} />],
          ["Invoice", o.invoice_number],
        ]}
      />
      <div className="cols">
        <div className="stack wide">
          <Section title="Products">
            <Table
              rows={d.lines}
              id={(l) => l.id}
              empty=""
              columns={[
                {
                  label: "Product",
                  cell: (l) => (
                    <>
                      {l.product_id ? <Link href={`/admin/products/${l.product_id}`}>{l.title}</Link> : l.title}
                      <br />
                      <span className="soft">{l.sku}</span>
                    </>
                  ),
                },
                { label: "Ordered", right: true, cell: (l) => l.quantity },
                { label: "Held", right: true, cell: (l) => l.held ?? "" },
                { label: "Shipped", right: true, cell: (l) => l.fulfilled },
                { label: "Cancelled", right: true, cell: (l) => l.cancelled || "" },
                { label: "Returned", right: true, cell: (l) => l.returned || "" },
                { label: "Price", right: true, cell: (l) => m(l.unit_price_minor) },
              ]}
            />
            {canPack && (
              <div className="box">
                <ActionForm
                  open
                  path={`/orders/${id}/parcels`}
                  label="Pack a parcel"
                  tone="main"
                  submit="Parcel is packed"
                  fields={[
                    {
                      name: "lines",
                      label: "What goes in it",
                      type: "rows",
                      columns: [{ name: "quantity", label: "Quantity", type: "number", min: 0 }],
                      rows: toPack.map((l) => ({
                        label: `${l.title}, ${l.held ?? 0} held`,
                        fixed: { order_line_id: l.id },
                        values: { quantity: l.held ?? 0 },
                      })),
                    },
                  ]}
                />
              </div>
            )}
          </Section>
          <Section title="Parcels">
            {!d.parcels.length && <p className="soft">Nothing packed yet.</p>}
            {d.parcels.map((p) => (
              <div key={p.id} className="box stack">
                <div className="row between">
                  <h3>
                    {p.number} <Status value={p.status} entity="fulfillment" />
                  </h3>
                  <a href={`/api/v1/orders/${id}/parcels/${p.id}/packing-slip`} target="_blank" rel="noopener">
                    Packing slip PDF
                  </a>
                </div>
                <p>{p.lines?.map((l) => `${l.quantity} x ${l.title}`).join(", ")}</p>
                {p.tracking_number && (
                  <p>
                    {p.carrier} <span className="num strong">{p.tracking_number}</span>{" "}
                    {p.tracking_url && (
                      <a href={p.tracking_url} target="_blank" rel="noopener noreferrer">
                        Follow
                      </a>
                    )}{" "}
                    {p.label_url.startsWith("https://") && (
                      <a href={p.label_url} target="_blank" rel="noopener noreferrer">
                        Open label
                      </a>
                    )}
                  </p>
                )}
                {p.status !== "packed" && p.status !== "cancelled" && o.channel === "shopify" && (
                  <p className="soft">{p.shopify_id ? "Shopify has this parcel." : "Waiting to reach Shopify."}</p>
                )}
                {p.status === "packed" && (
                  <>
                    {connected.shipping && !p.label_url && <Label parcelId={p.id} />}
                    <ActionForm
                      path={`/parcels/${p.id}/ship`}
                      label="Ship this parcel"
                      tone="main"
                      submit="Mark as shipped"
                      done="Shipped. Stock is updated."
                      fields={[
                        ...tracking(p),
                        {
                          name: "shipping_cost_minor",
                          label: "What the label cost, USD",
                          type: "money",
                          value: p.shipping_cost_minor,
                        },
                      ]}
                    />
                  </>
                )}
                {p.status === "shipped" && (
                  <div className="row">
                    <ActionForm path={`/parcels/${p.id}/deliver`} label="Mark delivered" />
                    <ActionForm
                      path={`/parcels/${p.id}/tracking`}
                      method="PUT"
                      label="Correct tracking"
                      fields={tracking(p)}
                    />
                  </div>
                )}
              </div>
            ))}
          </Section>
          <Section title="Returns">
            <>
              {!d.returns.length && <p className="soft">No returns.</p>}
              {d.returns.map((r) => (
                <div key={r.id} className="box stack">
                  <h3>
                    {r.number} <Status value={r.status} entity="customer_return" />
                  </h3>
                  <p>
                    {r.lines?.map((l) => `${l.quantity} x ${l.title}`).join(", ")}
                    <br />
                    <span className="soft">{r.reason}</span>
                  </p>
                  <div className="row">
                    {r.status === "requested" && (
                      <>
                        <ActionForm
                          path={`/returns/${r.id}/status`}
                          label="Approve return"
                          body={{ status: "approved" }}
                        />
                        <ActionForm
                          path={`/returns/${r.id}/status`}
                          label="Reject"
                          tone="danger"
                          body={{ status: "rejected" }}
                          confirm={{
                            title: `Reject return ${r.number}?`,
                            text: "This cannot be undone.",
                            action: "Reject return",
                            keep: "Keep return",
                          }}
                        />
                      </>
                    )}
                    {r.status === "approved" && (
                      <>
                        <ActionForm path={`/returns/${r.id}/status`} label="It arrived" body={{ status: "received" }} />
                        <ActionForm
                          path={`/returns/${r.id}/status`}
                          label="Cancel return"
                          tone="danger"
                          body={{ status: "cancelled" }}
                          confirm={{
                            title: `Cancel return ${r.number}?`,
                            text: "This cannot be undone.",
                            keep: "Keep return",
                          }}
                        />
                      </>
                    )}
                    {r.status === "received" && (
                      <ActionForm
                        path={`/returns/${r.id}/inspection`}
                        label="Inspect"
                        tone="main"
                        submit="Save inspection"
                        fields={[
                          {
                            name: "bin_id",
                            label: "Put good units in",
                            type: "select",
                            options: options(
                              d.bins,
                              (b) => b.id,
                              (b) => b.label,
                            ),
                            value: d.bins[0]?.id,
                            required: true,
                          },
                          {
                            name: "lines",
                            label: "Condition",
                            type: "rows",
                            columns: [
                              { name: "restocked", label: "Good, back to stock", type: "number", min: 0 },
                              { name: "damaged", label: "Damaged", type: "number", min: 0 },
                            ],
                            rows: (r.lines ?? []).map((l) => ({
                              label: `${l.quantity} x ${l.title}`,
                              fixed: { line_id: l.id },
                              values: { restocked: l.quantity, damaged: 0 },
                            })),
                          },
                        ]}
                      />
                    )}
                    {r.status === "inspected" && (
                      <>
                        {left > 0 && online && (
                          <ActionForm
                            path={`/orders/${id}/refunds`}
                            label="Refund"
                            submit={practice ? "Refund practice money" : "Refund through Shopify"}
                            once
                            confirm={{
                              title: "Refund the customer?",
                              text: `${payer} sends the money back. This cannot be undone.`,
                              action: "Refund",
                            }}
                            done={
                              practice ? "Refunded." : "Sent to Shopify. It shows as completed when Shopify confirms."
                            }
                            body={{ return_id: r.id }}
                            fields={[
                              {
                                name: "amount_minor",
                                label: `Amount, up to ${m(left)}`,
                                type: "money",
                                required: true,
                              },
                              { name: "reason", label: "Reason", required: true, value: r.reason },
                            ]}
                          />
                        )}
                        <ActionForm
                          path={`/returns/${r.id}/replacement`}
                          label="Send a replacement"
                          tone="plain"
                          go="/admin/orders/{id}"
                        />
                        <ActionForm
                          path={`/returns/${r.id}/status`}
                          label="Close without refund"
                          tone="plain"
                          body={{ status: "closed" }}
                          confirm={{
                            title: `Close return ${r.number} without a refund?`,
                            text: "This cannot be undone.",
                            action: "Close return",
                          }}
                        />
                      </>
                    )}
                  </div>
                </div>
              ))}
              {d.lines.some((l) => l.fulfilled > l.returned) && (
                <ActionForm
                  path={`/orders/${id}/returns`}
                  label="Open a return"
                  submit="Save return"
                  fields={[
                    { name: "reason", label: "Reason", required: true },
                    {
                      name: "lines",
                      label: "Coming back",
                      type: "rows",
                      columns: [{ name: "quantity", label: "Quantity", type: "number", min: 0 }],
                      rows: d.lines
                        .filter((l) => l.fulfilled > 0)
                        .map((l) => ({
                          label: `${l.title}, ${l.fulfilled} shipped`,
                          fixed: { order_line_id: l.id },
                          values: { quantity: 0 },
                        })),
                    },
                  ]}
                />
              )}
            </>
          </Section>
          <Section title="Refunds">
            <Table
              rows={d.refunds}
              id={(r) => r.id}
              empty="No refunds."
              columns={[
                {
                  label: "Refund",
                  cell: (r) => (
                    <>
                      {r.number}
                      <br />
                      <span className="soft">{r.reason}</span>
                    </>
                  ),
                },
                { label: "Amount", right: true, cell: (r) => m(r.amount_minor) },
                {
                  label: "Status",
                  cell: (r) => (
                    <>
                      <Status value={r.status} entity="refund" />
                      <br />
                      <span className="error">{r.error}</span>
                    </>
                  ),
                },
              ]}
            />
            {left > 0 && online && (
              <ActionForm
                path={`/orders/${id}/refunds`}
                label="Refund without a return"
                tone="plain"
                submit={practice ? "Refund practice money" : "Refund through Shopify"}
                once
                confirm={{
                  title: "Refund the customer?",
                  text: `${payer} sends the money back. This cannot be undone.`,
                  action: "Refund",
                }}
                done={practice ? "Refunded." : "Sent to Shopify. It shows as completed when Shopify confirms."}
                body={{ return_id: null }}
                fields={[
                  { name: "amount_minor", label: `Amount, up to ${m(left)}`, type: "money", required: true },
                  { name: "reason", label: "Reason", required: true },
                ]}
              />
            )}
          </Section>
        </div>
        <div className="stack wide">
          <Section title="Money">
            <Facts
              items={[
                ["Items", m(o.subtotal_minor)],
                ["Discount", o.discount_minor ? m(o.discount_minor) : ""],
                ["Shipping", m(o.shipping_minor)],
                ["Tax", m(o.tax_minor)],
                [
                  "Total",
                  <span key="t" className="strong">
                    {m(o.total_minor)}
                  </span>,
                ],
                ["Paid", m(o.paid_minor)],
                ["Refunded", o.refunded_minor ? m(o.refunded_minor) : ""],
              ]}
            />
          </Section>
          {d.profit && (
            <Section title="Profit on this order">
              <Facts
                items={[
                  ["Sales before tax", usd(d.profit.sales)],
                  ["Product cost", usd(d.profit.cogs)],
                  ["Shopify fees", usd(d.profit.fees)],
                  ["Shipping labels", usd(d.profit.label)],
                  [
                    "Left over",
                    <span key="c" className="strong">
                      {usd(d.profit.contribution)}
                    </span>,
                  ],
                ]}
              />
            </Section>
          )}
          {d.payments.length > 0 && (
            <Section title="Payments">
              <Table
                rows={d.payments}
                id={(x) => x.id}
                empty=""
                columns={[
                  {
                    label: "Payment",
                    cell: (x) => (
                      <>
                        <Status value={x.kind} /> <span className="soft">{x.method}</span>
                        <br />
                        <span className="soft">{time(x.processed_at)}</span>
                      </>
                    ),
                  },
                  { label: "Amount", right: true, cell: (x) => m(x.amount_minor) },
                  {
                    label: "Result",
                    cell: (x) => (
                      <>
                        <Status value={x.status} />
                        {x.message && <p className="error">{x.message}</p>}
                      </>
                    ),
                  },
                ]}
              />
            </Section>
          )}
          {online && (
            <Section title="The customer's page">
              <p className="soft">
                The customer follows the order with a private link. Make one here when they call and cannot find it.
              </p>
              <ActionForm path={`/orders/${id}/link`} label="Make a private link" tone="plain" show="url" />
            </Section>
          )}
          <Section title="History">
            <Trail rows={d.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
