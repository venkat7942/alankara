"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PricingResult } from "@/services/pricing-math";
type Answer = {
  landed_cost_minor: string;
  cost_status: string;
  suggested_price_minor: number;
  result: PricingResult;
} | null;
const usd = (n: number) => `$${(n / 100).toFixed(2)}`;
export default function PriceCalculator({
  variants,
  defaults,
  canSet,
}: {
  variants: { value: string; label: string }[];
  defaults: { margin: number; discount: number; fee: number; fixed: number; shipping: number };
  canSet: boolean;
}) {
  const router = useRouter();
  const [variant, setVariant] = useState(variants[0]?.value ?? ""),
    [v, setV] = useState({
      price: "",
      margin: (defaults.margin / 100).toString(),
      discount: "0",
      fee: (defaults.fee / 100).toString(),
      fixed: (defaults.fixed / 100).toFixed(2),
      shipping: (defaults.shipping / 100).toFixed(2),
    });
  const [answer, setAnswer] = useState<Answer>(null),
    [message, setMessage] = useState(""),
    [good, setGood] = useState(false);
  const cents = (s: string) => Math.round(Number(s) * 100);
  async function call(path: string, method: string, body: object) {
    const r = await fetch(`/api/v1/variants/${variant}/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setGood(Boolean(r?.ok));
    if (!r?.ok) setMessage(j?.error?.message ?? "The server could not be reached.");
    return r?.ok ? j : null;
  }
  async function work(e?: React.FormEvent) {
    e?.preventDefault();
    setMessage("");
    const j = await call("pricing", "POST", {
      ...(v.price ? { price_minor: cents(v.price) } : {}),
      target_margin_bp: cents(v.margin),
      discount_bp: cents(v.discount),
      fee_bp: cents(v.fee),
      fee_fixed_minor: cents(v.fixed),
      shipping_minor: cents(v.shipping),
    });
    if (j) {
      setAnswer(j.data);
      if (!j.data) setMessage("This product has no cost yet. Receive stock first.");
    }
  }
  async function save(price: number) {
    setMessage("");
    const j = await call("price", "PUT", { price_minor: price, reason: "Set from the calculator" });
    if (j) {
      setMessage(`Price set to ${usd(price)}.`);
      router.refresh();
    }
  }
  const input = (k: keyof typeof v, label: string) => (
    <label className="field">
      {label}
      <input
        inputMode="decimal"
        value={v[k]}
        onChange={(e) => {
          setV({ ...v, [k]: e.target.value });
          setAnswer(null);
        }}
      />
    </label>
  );
  const r = answer?.result,
    price = v.price ? cents(v.price) : (answer?.suggested_price_minor ?? 0);
  return (
    <form className="box stack" onSubmit={work}>
      <h2>Margin calculator</h2>
      <div className="fields">
        <label className="field full">
          Product
          <select
            value={variant}
            onChange={(e) => {
              setVariant(e.target.value);
              setAnswer(null);
            }}
          >
            {variants.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {input("price", "Price, or empty for a suggestion")}
        {input("margin", "Target contribution margin, %")}
        {input("discount", "Discount, %")}
        {input("fee", "Channel fee, %")}
        {input("fixed", "Fixed fee per order")}
        {input("shipping", "Shipping you pay")}
      </div>
      <div>
        <button className="btn" disabled={!variant}>
          Work it out
        </button>
      </div>
      {message && (
        <p className={good ? "good" : "error"} role="status">
          {message}
        </p>
      )}
      {r && answer && (
        <>
          <div className="stats">
            <div>
              <b>{usd(answer.suggested_price_minor)}</b>suggested price
            </div>
            <div>
              <b>{usd(Number(answer.landed_cost_minor))}</b>landed cost, {answer.cost_status}
            </div>
            <div>
              <b>{usd(r.breakEvenMinor)}</b>break-even price
            </div>
            <div>
              <b>{(r.grossMarginBp / 100).toFixed(1)}%</b>gross margin at {usd(price)}
            </div>
            <div>
              <b>{usd(r.contributionMinor)}</b>left per unit, {(r.contributionMarginBp / 100).toFixed(2)}%
            </div>
            <div>
              <b>{usd(r.feesMinor)}</b>fees
            </div>
            {r.discountImpactMinor > 0 && (
              <div>
                <b>{usd(r.discountImpactMinor)}</b>given up to the discount
              </div>
            )}
          </div>
          {canSet && (
            <div>
              <button type="button" className="btn" onClick={() => save(price)}>
                Set price to {usd(price)}
              </button>
            </div>
          )}
        </>
      )}
    </form>
  );
}
