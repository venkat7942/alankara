"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useConfirm } from "./ConfirmDialog";
type Rate = { id: string; provider: string; service: string; amountMinor: number; days: number | null };
/** Shows label prices, then buys the one you choose after you confirm the amount. */
export default function Label({ parcelId }: { parcelId: string }) {
  const router = useRouter(),
    [rates, setRates] = useState<Rate[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [ask, dialog] = useConfirm();
  // Prices belong to one weight and size, so any change throws them away, even prices still on their way.
  const size = useRef(0);
  function changed() {
    size.current++;
    setRates(null);
  }
  async function post(path: string, body: object) {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/v1/parcels/${parcelId}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) {
      setError(j?.error?.message ?? "The server could not be reached.");
      return null;
    }
    return j.data;
  }
  async function get(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      n = (k: string) => Number(f.get(k)),
      mine = size.current;
    const found = await post("rates", {
      weight_g: n("weight"),
      length_cm: n("length"),
      width_cm: n("width"),
      height_cm: n("height"),
    });
    if (mine === size.current) setRates(found);
  }
  async function buy(r: Rate) {
    if (
      !(await ask({
        title: `Buy this ${r.provider} label for $${(r.amountMinor / 100).toFixed(2)}?`,
        text: "Your label account is charged.",
        action: "Buy label",
      }))
    )
      return;
    if (await post("label", { rate_id: r.id, carrier: r.provider, amount_minor: r.amountMinor })) router.refresh();
  }
  return (
    <div className="stack">
      <form className="fields" onSubmit={get} onChange={changed}>
        {[
          ["weight", "Weight, g"],
          ["length", "Length, cm"],
          ["width", "Width, cm"],
          ["height", "Height, cm"],
        ].map(([k, l]) => (
          <label key={k} className="field">
            {l}
            <input name={k} type="number" min={1} step="any" required />
          </label>
        ))}
        <div style={{ alignSelf: "end" }}>
          <button className="btn plain" disabled={busy}>
            Get label prices
          </button>
        </div>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {rates &&
        (rates.length ? (
          <ul className="log">
            {rates.map((r) => (
              <li key={r.id} className="row between">
                <span>
                  {r.provider} {r.service}
                  {r.days && `, about ${r.days} days`}
                </span>
                <button className="btn" disabled={busy} onClick={() => buy(r)}>
                  Buy for ${(r.amountMinor / 100).toFixed(2)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No prices for this address and size.</p>
        ))}
      {dialog}
    </div>
  );
}
