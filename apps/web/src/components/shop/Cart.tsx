"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import type { CartAnswer, SiteLine } from "@alankara/shared/dto/site";
import { send } from "@/client/send";
import { STATES, usd } from "./Card";
import { setCart, setOpened, useSaved, type Line } from "./saved";

/** Asks the server what the cart costs now. The browser knows only what and how many. */
export default function Cart() {
  const { cart, opened } = useSaved(),
    router = useRouter(),
    asked = JSON.stringify(cart),
    [answer, setAnswer] = useState<{ asked: string; cart: CartAnswer | null; error: string }>(),
    [round, setRound] = useState(0),
    [notes, setNotes] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    const lines: Line[] = JSON.parse(asked);
    if (!lines.length) return;
    void send<CartAnswer>("POST", "/site/cart", { lines }).then((r) => {
      if (!on) return;
      setAnswer({ asked, cart: r.ok ? r.data : null, error: r.message });
      if (r.ok && r.data.gone.length) {
        setNotes(["Something in your cart is no longer on the website. It was taken out."]);
        setCart(lines.filter((l) => !r.data.gone.includes(l.variant_id)));
      }
    });
    return () => {
      on = false;
    };
  }, [asked, round]);
  // Back from the payment page: if it was paid, this cart has become an order.
  useEffect(() => {
    if (!opened) return;
    void send<Answer<"/site/checkouts/:id">>("GET", `/site/checkouts/${opened.id}`).then((r) => {
      if (r.ok && r.data.status === "paid") router.replace(`/checkout/${opened.id}`);
    });
  }, [opened, router]);

  if (!cart.length)
    return (
      <div className="s-none">
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
        <p>Your cart is empty.</p>
        <Link href="/shop">See everything we have</Link>
      </div>
    );
  if (!answer) return <p role="status">Loading your cart</p>;
  if (!answer.cart)
    return (
      <div className="s-none">
        <p className="error" role="alert">
          {answer.error}
        </p>
        <button type="button" className="btn plain" onClick={() => setRound(round + 1)}>
          Try again
        </button>
      </div>
    );
  const c = answer.cart,
    // While a new number is on its way the old price stays, marked as not current.
    waiting = answer.asked !== asked,
    lines = c.lines.filter((l) => cart.some((x) => x.variant_id === l.variant_id)),
    change = (id: string, quantity: number) => {
      setNotes([]);
      setCart(cart.map((l) => (l.variant_id === id ? { ...l, quantity } : l)));
    };
  async function checkout() {
    setBusy(true);
    setNotes([]);
    const wanted = lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity, price_minor: l.price_minor! })),
      about = JSON.stringify(wanted);
    const go = async (key: string): Promise<void> => {
      const r = await send<{ id: string; url: string; status: string }>("POST", "/site/checkouts", {
        key,
        lines: wanted,
      });
      // An old checkout of this very cart has closed: open a new one.
      if (r.ok && r.data.status === "expired" && key === opened?.key) return go(crypto.randomUUID());
      if (r.ok) {
        setOpened({ key, cart: about, id: r.data.id });
        if (r.data.status === "paid") return router.push(`/checkout/${r.data.id}`);
        if (r.data.url.startsWith("/")) return router.push(r.data.url);
        window.location.assign(r.data.url);
        return;
      }
      setBusy(false);
      setNotes(r.code === "cart_changed" ? r.problems.map((p) => p.message) : [r.message]);
      if (r.code === "cart_changed") setRound((x) => x + 1);
    };
    await go(opened?.cart === about ? opened.key : crypto.randomUUID());
  }
  return (
    <div className="s-cart" aria-busy={waiting}>
      <div className="s-found">
        {notes.length > 0 && (
          <div className="s-told" role="alert">
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        )}
        <ul className="s-lines">
          {lines.map((l) => (
            <Row key={l.variant_id} l={l} change={(q) => change(l.variant_id, q)} />
          ))}
        </ul>
        <Link href="/shop">Keep shopping</Link>
      </div>
      <section className="s-sum" aria-label="Total">
        <Sums subtotal={c.subtotal_minor} shipping={c.shipping} />
        {!c.shipping && <p className="soft">Shipping and tax are added on the payment page.</p>}
        <button type="button" className="btn" disabled={busy || waiting || !c.ready} onClick={() => void checkout()}>
          {busy ? "Opening the checkout" : "Go to checkout"}
        </button>
        {!c.ready && !waiting && <p className="error">Change or remove the marked products first.</p>}
        <p className="soft">
          {c.checkout === "shopify"
            ? "You pay on Shopify's secure page. We never see your card."
            : c.checkout === "practice"
              ? "This is the practice checkout. No real money is taken."
              : "This shop cannot take payments yet."}
        </p>
      </section>
    </div>
  );
}
function Row({ l, change }: { l: SiteLine; change: (quantity: number) => void }) {
  const wrong = l.buy !== "ok" ? STATES[l.buy] : l.quantity > l.most ? `Only ${l.most} left` : "";
  return (
    <li>
      <Link href={`/products/${l.slug}`} className="s-photo" tabIndex={-1} aria-hidden>
        {l.image && <img src={l.image.small} alt="" width={l.image.width} height={l.image.height} />}
      </Link>
      <div>
        <Link href={`/products/${l.slug}`} className="strong">
          {l.name}
        </Link>
        {l.options && <p className="soft">{l.options}</p>}
        <p>
          {l.price_minor !== null && usd(l.price_minor)}{" "}
          {l.was_minor && (
            <s className="soft">
              <span className="s-unseen">Before </span>
              {usd(l.was_minor)}
            </s>
          )}
        </p>
        {wrong && <p className="error">{wrong}</p>}
        <div className="row">
          {l.most > 0 && (
            <label className="s-qty">
              <span>
                Quantity<span className="s-unseen"> of {l.name}</span>
              </span>
              <select value={l.quantity} onChange={(e) => change(Number(e.target.value))}>
                {Array.from({ length: Math.max(l.most, l.quantity) }, (_, i) => (
                  <option key={i} disabled={i + 1 > l.most}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="link" onClick={() => change(0)}>
            Remove<span className="s-unseen"> {l.name}</span>
          </button>
        </div>
      </div>
      <b className="num">{l.buy === "ok" && usd(l.price_minor! * l.quantity)}</b>
    </li>
  );
}
export function Sums({
  subtotal,
  shipping,
}: {
  subtotal: number;
  shipping: { title: string; price_minor: number } | null;
}) {
  return (
    <dl className="s-sums">
      <div>
        <dt>Products</dt>
        <dd>{usd(subtotal)}</dd>
      </div>
      {shipping && (
        <>
          <div>
            <dt>Shipping, {shipping.title.toLowerCase()}</dt>
            <dd>{usd(shipping.price_minor)}</dd>
          </div>
          <div className="strong">
            <dt>Total</dt>
            <dd>{usd(subtotal + shipping.price_minor)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}
