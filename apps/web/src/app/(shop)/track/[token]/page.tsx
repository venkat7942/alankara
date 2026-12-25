import type { Metadata } from "next";
import Link from "next/link";
import type { GuestOrder } from "@alankara/shared/dto/site";
import { formatMoney } from "@alankara/shared/utilities/money";
import { call } from "@/client/api";
import { shop } from "@/client/site";
import ActionForm from "@/components/ActionForm";
import { addressText, day } from "@/components/ui";
export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };

const STAGES = ["Ordered", "Being packed", "On its way", "Delivered"];
/** Our own steps in the warehouse mean little to a customer, so several of them read as one. */
const SAY: Record<string, [number, string]> = {
  received: [0, "We are waiting for your payment"],
  payment_pending: [0, "We are waiting for your payment"],
  payment_confirmed: [0, "We have your order"],
  picking: [1, "We are packing your order"],
  packing: [1, "We are packing your order"],
  ready_to_ship: [1, "Your parcel is packed and leaves soon"],
  shipped: [2, "Your order is on its way"],
  delivered: [3, "Your order was delivered"],
  closed: [3, "Your order was delivered"],
  cancelled: [-1, "This order was cancelled"],
};
const RETURNS: Record<string, string> = {
  requested: "We are looking at your request",
  approved: "Approved. Send the parcel back to us",
  rejected: "Not accepted",
  received: "It arrived. We are checking it",
  inspected: "Checked. Your refund comes next",
  refunded: "Refunded",
  replaced: "A new one is on its way",
  cancelled: "Cancelled",
  closed: "Finished",
};
export default async function GuestOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params,
    [r, s] = await Promise.all([call("GET", `/site/orders/${encodeURIComponent(token)}`), shop()]);
  if (r.status !== 200)
    return (
      <div className="s-in s-page">
        <h1>This link no longer works</h1>
        <p>Private links end after 60 days. Ask for a new one with your order number.</p>
        <p>
          <Link href="/track" className="btn">
            Get a new link
          </Link>
        </p>
      </div>
    );
  const o = r.body.data as GuestOrder,
    m = (n: number) => formatMoney(n, o.currency),
    [stage, words] = SAY[o.status] ?? [0, "We have your order"],
    back = o.lines.filter((l) => l.returnable > 0);
  return (
    <div className="s-in s-page">
      <p className="soft">
        Order {o.number}, placed {day(o.placed_at)}
      </p>
      <h1>{words}</h1>
      {stage >= 0 && (
        <ol className="s-way" aria-label="Where your order is">
          {STAGES.map((x, i) => (
            <li key={x} className={i <= stage ? "done" : ""} aria-current={i === stage ? "step" : undefined}>
              {x}
            </li>
          ))}
        </ol>
      )}
      {o.cancel_requested_at && o.status !== "cancelled" && (
        <p className="s-told">You asked us to cancel this order. We will look at it before anything is sent.</p>
      )}
      {o.refunded_minor > 0 && <p>{m(o.refunded_minor)} was refunded to the way you paid.</p>}
      <div className="s-cart">
        <div className="s-found">
          {o.parcels.map((p) => (
            <section key={p.number} className="box stack">
              <h2>{p.status === "delivered" ? "Delivered parcel" : "Parcel on its way"}</h2>
              <p>
                {p.carrier}, tracking number <b>{p.tracking_number}</b>.{" "}
                {p.delivered_at ? `Delivered ${day(p.delivered_at)}.` : p.shipped_at && `Sent ${day(p.shipped_at)}.`}
              </p>
              {p.tracking_url && (
                <p>
                  <a href={p.tracking_url} target="_blank" rel="noopener noreferrer">
                    Follow it with {p.carrier}
                  </a>
                </p>
              )}
            </section>
          ))}
          {o.returns.map((x) => (
            <section key={x.number} className="box stack">
              <h2>Return {x.number}</h2>
              <p>
                {RETURNS[x.status] ?? x.status}. Your reason: {x.reason}
              </p>
            </section>
          ))}
          <section className="stack">
            <h2>Delivery address</h2>
            <p className="pre">{addressText(o.address)}</p>
          </section>
          {o.can_cancel && (
            <ActionForm
              path={`/site/orders/${token}/cancel`}
              label="Ask to cancel"
              submit="Ask to cancel this order"
              tone="plain"
              intro="Nothing has been sent yet. We answer before we pack it."
              done="We have your request."
              fields={[{ name: "reason", label: "Why? You can leave this empty.", type: "textarea" }]}
            />
          )}
          {o.can_return && back.length > 0 && (
            <ActionForm
              path={`/site/orders/${token}/returns`}
              label="Return something"
              submit="Ask to return"
              tone="plain"
              intro={`You can ask until ${day(o.return_until!)}. Wait for our answer before you send anything.`}
              done="We have your request."
              fields={[
                {
                  name: "lines",
                  label: "What comes back?",
                  type: "rows",
                  columns: [{ name: "quantity", label: "Quantity", type: "number", min: 0 }],
                  rows: back.map((l) => ({
                    label: `${l.title}, up to ${l.returnable}`,
                    fixed: { order_line_id: l.id },
                    values: { quantity: 0 },
                  })),
                },
                {
                  name: "reason",
                  label: "Why?",
                  type: "select",
                  required: true,
                  empty: "Choose",
                  options: o.reasons.map((x) => ({ value: x, label: x })),
                },
              ]}
            />
          )}
          {s.email && (
            <p>
              Questions? Write to <a href={`mailto:${s.email}?subject=${encodeURIComponent(o.number)}`}>{s.email}</a>.
            </p>
          )}
        </div>
        <section className="s-sum" aria-label="What you ordered">
          <ul>
            {o.lines.map((l) => (
              <li key={l.id}>
                <span>
                  {l.quantity} x {l.title}
                </span>
                <span className="num">{m(l.quantity * l.unit_price_minor)}</span>
              </li>
            ))}
          </ul>
          <dl className="s-sums">
            {(
              [
                ["Products", o.subtotal_minor],
                ["Discount", -o.discount_minor],
                [o.shipping_method ? `Shipping, ${o.shipping_method.toLowerCase()}` : "Shipping", o.shipping_minor],
                ["Tax", o.tax_minor],
              ] as const
            )
              .filter(([k, v]) => v || k === "Products")
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{m(v)}</dd>
                </div>
              ))}
            <div className="strong">
              <dt>Total</dt>
              <dd>{m(o.total_minor)}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
