"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { PricingResult } from "@/services/pricing-math";
type Answer = {
  variant: string;
  price: number;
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
    [good, setGood] = useState(false),
    [busy, setBusy] = useState<"work" | "save" | null>(null);
  // Counts questions asked. An answer to an older question, or to other numbers, is dropped.
  const asked = useRef(0),
    saving = useRef(false);
  function changed() {
    asked.current++;
    setAnswer(null);
    setBusy(null);
  }
  const cents = (s: string) => Math.round(Number(s) * 100);
  async function call(id: string, path: string, method: string, body: object) {
    const r = await fetch(`/api/v1/variants/${id}/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const j = await r?.json().catch(() => null);
    return r?.ok
      ? { ok: true as const, data: j?.data }
      : { ok: false as const, text: String(j?.error?.message ?? "The server could not be reached.") };
  }
  async function work(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    const mine = ++asked.current,
      typed = v.price ? cents(v.price) : null;
    setBusy("work");
    setMessage("");
    const j = await call(variant, "pricing", "POST", {
      ...(typed === null ? {} : { price_minor: typed }),
      target_margin_bp: cents(v.margin),
      discount_bp: cents(v.discount),
      fee_bp: cents(v.fee),
      fee_fixed_minor: cents(v.fixed),
      shipping_minor: cents(v.shipping),
    });
    if (mine !== asked.current) return;
    setBusy(null);
    setGood(false);
    if (!j.ok) setMessage(j.text);
    else if (!j.data) setMessage("This product has no cost yet. Receive stock first.");
    else setAnswer({ ...j.data, variant, price: typed ?? j.data.suggested_price_minor });
  }
  async function save(a: NonNullable<Answer>) {
    // Two clicks can arrive before the button is drawn as locked.
    if (saving.current) return;
    saving.current = true;
    setBusy("save");
    setMessage("");
    const j = await call(a.variant, "price", "PUT", { price_minor: a.price, reason: "Set from the calculator" });
    saving.current = false;
    setBusy(null);
    setGood(j.ok);
    setMessage(j.ok ? `Price set to ${usd(a.price)}.` : j.text);
    if (j.ok) router.refresh();
  }
  const input = (k: keyof typeof v, label: string) => (
    <label className="field">
      {label}
      <input
        inputMode="decimal"
        value={v[k]}
        disabled={busy === "save"}
        onChange={(e) => {
          setV({ ...v, [k]: e.target.value });
          changed();
        }}
      />
    </label>
  );
  const r = answer?.result,
    price = answer?.price ?? 0;
  return (
    <form className="box stack" onSubmit={work}>
      <h2>Margin calculator</h2>
      <div className="fields">
        <label className="field full">
          Product
          <select
            value={variant}
            disabled={busy === "save"}
            onChange={(e) => {
              setVariant(e.target.value);
              changed();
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
        <button className="btn" disabled={!variant || busy !== null}>
          {busy === "work" ? "Working" : "Work it out"}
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
              <button type="button" className="btn" disabled={busy !== null} onClick={() => save(answer)}>
                {busy === "save" ? "Saving" : `Set price to ${usd(price)}`}
              </button>
            </div>
          )}
        </>
      )}
    </form>
  );
}
