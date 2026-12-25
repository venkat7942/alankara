"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import { send } from "@/client/send";
import { Pick, Text } from "@/components/inputs";
import Stepper, { type Step } from "@/components/Stepper";
import "@/components/work.css";
import { usd } from "./Card";
import { Sums } from "./Cart";
import { STATES } from "./states";

type Form = {
  email: string;
  phone: string;
  name: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  result: "paid" | "declined" | "";
};
type Key = keyof Form;
const EMPTY: Form = {
  email: "",
  phone: "",
  name: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postal_code: "",
  result: "",
};
const PARTS: { key: string; label: string; needs: Key[] }[] = [
  { key: "contact", label: "Contact", needs: ["email"] },
  { key: "address", label: "Address", needs: ["name", "line1", "city", "state", "postal_code"] },
  { key: "payment", label: "Payment", needs: ["result"] },
  { key: "review", label: "Review", needs: [] },
];
const ASK: Partial<Record<Key, string>> = {
  email: "Enter an email address like name@example.com.",
  name: "Enter the name on the parcel.",
  line1: "Enter the street and number.",
  city: "Enter the city.",
  state: "Choose the state.",
  postal_code: "Enter a ZIP code like 85001.",
  result: "Choose how the practice payment ends.",
};
const fine = (k: Key, v: string) =>
  k === "email" ? /^\S+@\S+\.\S+$/.test(v) : k === "postal_code" ? /^\d{5}(-\d{4})?$/.test(v) : v.trim() !== "";
/** The practice payment page. It looks and works like a checkout, and never asks for a card number. */
export default function PracticeForm({ c }: { c: Answer<"/site/checkouts/:id"> }) {
  const router = useRouter(),
    store = `practice-${c.id}`,
    [form, setForm] = useState<Form>(EMPTY),
    [at, setAt] = useState("contact"),
    [seen, setSeen] = useState<string[]>([]),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(c.error),
    [refused, setRefused] = useState<Partial<Record<Key, string>>>({});
  // What was typed survives a reload of this tab, and is gone when the tab is closed.
  useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem(store) ?? "{}");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the server cannot know this tab's storage
      setForm({ ...EMPTY, ...kept.form });
      setAt(PARTS.some((p) => p.key === kept.at) ? kept.at : "contact");
      setSeen(kept.seen ?? []);
    } catch {
      /* Nothing kept: start empty. */
    }
    setReady(true);
  }, [store]);
  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(store, JSON.stringify({ form, at, seen }));
    } catch {
      /* This browser keeps nothing. The form still works. */
    }
  }, [ready, store, form, at, seen]);

  const missing = (p: (typeof PARTS)[number]) => p.needs.filter((k) => refused[k] || !fine(k, form[k])),
    all = PARTS.flatMap(missing);
  const steps: Step[] = PARTS.map((p) => ({
    key: p.key,
    label: p.label,
    state:
      p.key === "review"
        ? all.length
          ? "blocked"
          : "in_progress"
        : !missing(p).length
          ? "completed"
          : p.key === at
            ? "in_progress"
            : seen.includes(p.key)
              ? "needs_attention"
              : "not_started",
  }));
  const place = PARTS.findIndex((p) => p.key === at),
    set = (k: Key) => (v: string) => {
      setForm((f) => ({ ...f, [k]: v }));
      setRefused((r) => ({ ...r, [k]: undefined }));
      setError("");
    },
    wrong = (k: Key) => refused[k] ?? (seen.includes(at) && !fine(k, form[k]) ? ASK[k] : undefined);
  const go = (key: string, field?: Key) => {
    setSeen((s) => [...new Set([...s, at])]);
    setAt(key);
    if (field) setTimeout(() => document.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus(), 50);
  };
  function next() {
    const bad = missing(PARTS[place]!)[0];
    if (bad) {
      setSeen((s) => [...new Set([...s, at])]);
      document.querySelector<HTMLElement>(`[data-field="${bad}"]`)?.focus();
    } else go(PARTS[place + 1]!.key);
  }
  async function pay() {
    setBusy(true);
    const { email, result, ...address } = form;
    const r = await send<{ status: string; message: string }>("POST", `/site/checkouts/${c.id}/practice-payment`, {
      email: email.trim(),
      result,
      address,
    });
    if (r.ok && r.data.status === "paid") {
      try {
        sessionStorage.removeItem(store);
      } catch {
        /* See above. */
      }
      return router.replace(`/checkout/${c.id}`);
    }
    setBusy(false);
    if (r.ok) return setError(r.data.message);
    setError(r.message);
    const fields = Object.fromEntries(r.problems.map((p) => [p.path.split(".").pop(), p.message]));
    if (r.status === 422) setRefused(fields);
  }
  const total = c.subtotal_minor + (c.shipping?.price_minor ?? 0),
    field = (k: Key, label: string, more: object = {}) => (
      <Text label={label} name={k} value={form[k]} change={set(k)} error={wrong(k)} {...more} />
    ),
    fix = (key: string, bad: Key | undefined, name: string) => (
      <button type="button" className="link" onClick={() => go(key, bad)}>
        {bad ? "Fix" : "Change"}
        <span className="s-unseen"> {name}</span>
      </button>
    );
  return (
    <div className="s-cart">
      <form
        className="s-found"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (at === "review") void pay();
          else next();
        }}
      >
        <Stepper steps={steps} at={at} go={go} label="Checkout steps" />
        {at === "contact" && (
          <div className="fields">
            {field("email", "Email", {
              type: "email",
              auto: "email",
              required: true,
              help: "For news about your order.",
            })}
            {field("phone", "Phone", { type: "tel", auto: "tel", help: "Only if the carrier needs to reach you." })}
          </div>
        )}
        {at === "address" && (
          <div className="fields">
            {field("name", "Full name", { auto: "name", required: true, full: true })}
            {field("line1", "Street and number", { auto: "address-line1", required: true, full: true })}
            {field("line2", "Apartment or floor", { auto: "address-line2", full: true })}
            {field("city", "City", { auto: "address-level2", required: true })}
            <Pick
              label="State"
              name="state"
              required
              empty="Choose"
              value={form.state}
              options={STATES}
              change={set("state")}
              error={wrong("state")}
            />
            {field("postal_code", "ZIP code", { auto: "postal-code", required: true })}
          </div>
        )}
        {at === "payment" && (
          <fieldset className="group">
            <legend>How should the practice payment end?</legend>
            {(
              [
                ["paid", "The card works"],
                ["declined", "The card is declined"],
              ] as const
            ).map(([value, label], i) => (
              <label key={value} className="check">
                <input
                  type="radio"
                  name="result"
                  data-field={i ? undefined : "result"}
                  checked={form.result === value}
                  onChange={() => set("result")(value)}
                />
                <span>{label}</span>
              </label>
            ))}
            {wrong("result") && <p className="error">{wrong("result")}</p>}
            <p className="soft">
              There is no card form, because no money moves here. In the real shop, Shopify asks for the card on its own
              page.
            </p>
          </fieldset>
        )}
        {at === "review" && (
          <dl className="s-check">
            <div>
              <dt>Contact</dt>
              <dd>{form.email || "No email yet"}</dd>
              <dd>{fix("contact", missing(PARTS[0]!)[0], "contact")}</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd className="pre">
                {[
                  form.name,
                  form.line1,
                  form.line2,
                  [form.city, form.state, form.postal_code].filter(Boolean).join(" "),
                ]
                  .filter(Boolean)
                  .join("\n") || "No address yet"}
              </dd>
              <dd>{fix("address", missing(PARTS[1]!)[0], "address")}</dd>
            </div>
            <div>
              <dt>Payment</dt>
              <dd>
                {form.result === "paid"
                  ? "Practice card that works"
                  : form.result
                    ? "Practice card that is declined"
                    : "Not chosen yet"}
              </dd>
              <dd>{fix("payment", missing(PARTS[2]!)[0], "payment")}</dd>
            </div>
          </dl>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          {place > 0 && (
            <button type="button" className="btn plain" onClick={() => go(PARTS[place - 1]!.key)}>
              Back
            </button>
          )}
          {at === "review" ? (
            <button className="btn" disabled={busy || all.length > 0}>
              {busy ? "Paying" : `Pay ${usd(total)} in practice money`}
            </button>
          ) : (
            <button className="btn">Continue</button>
          )}
        </div>
      </form>
      <section className="s-sum" aria-label="Your order">
        <ul>
          {c.lines.map((l) => (
            <li key={l.variant_id}>
              <span>
                {l.quantity} x {l.title}
              </span>
              <span className="num">{usd(l.unit_price_minor * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <Sums subtotal={c.subtotal_minor} shipping={c.shipping} />
        <Link href="/cart">Change your cart</Link>
      </section>
    </div>
  );
}
