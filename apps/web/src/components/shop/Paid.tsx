"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import { send } from "@/client/send";
import { usd } from "./Card";
import { Sums } from "./Cart";
import Muggu, { diamond } from "./Muggu";
import { orderMade } from "./saved";

type Checkout = Answer<"/site/checkouts/:id">;
/** After paying. The order exists once the payment company's message has arrived, not because this page was opened. */
export default function Paid({ first, email }: { first: Checkout; email: string }) {
  const router = useRouter(),
    [c, setC] = useState(first),
    [tries, setTries] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (c.status === "paid" && c.order) return orderMade(c.id);
    if (c.status !== "open" || tries > 40) return;
    const t = setTimeout(async () => {
      const r = await send<Checkout>("GET", `/site/checkouts/${c.id}`);
      if (r.ok) setC(r.data);
      setTries((n) => n + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [c, tries]);
  async function track() {
    setBusy(true);
    const r = await send<{ token: string }>("POST", `/site/checkouts/${c.id}/order-link`);
    if (r.ok) return router.push(`/track/${r.data.token}`);
    setBusy(false);
    setError(`${r.message} You can also open it from Track an order.`);
  }
  if (c.status === "paid" && c.order)
    return (
      <div className="s-thanks">
        <Muggu dots={diamond(3)} draw className="s-seal" />
        <h1>Thank you, your order is in</h1>
        <p className="s-lead">
          Your order number is <b>{c.order.number}</b>. Keep it, together with the email address you gave.
        </p>
        <section className="s-sum" aria-label="What you ordered">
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
          {c.shipping ? (
            <Sums subtotal={c.subtotal_minor} shipping={c.shipping} />
          ) : (
            <p className="row between strong">
              <span>Total with shipping and tax</span>
              <span>{usd(c.order.total_minor)}</span>
            </p>
          )}
        </section>
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={() => void track()}>
            {busy ? "Opening your order" : "Track your order"}
          </button>
          <Link href="/shop">Keep shopping</Link>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  if (c.status === "open")
    return (
      <div className="s-none">
        <h1>We are confirming your payment</h1>
        <p role="status">
          {tries > 40
            ? "This takes longer than usual. If you paid, your order is safe and the confirmation comes by email."
            : "This page changes by itself as soon as the payment company tells us. It usually takes a few seconds."}
        </p>
        <p>
          Did you not pay? <Link href="/cart">Your cart is still here.</Link>
        </p>
        {email && (
          <p>
            Questions? Write to <a href={`mailto:${email}`}>{email}</a>.
          </p>
        )}
      </div>
    );
  return (
    <div className="s-none">
      <h1>{c.status === "failed" ? "The payment did not go through" : "This checkout has closed"}</h1>
      <p>{c.error || "No money was taken. Your cart is still here."}</p>
      <Link href="/cart" className="btn">
        Go back to your cart
      </Link>
    </div>
  );
}
