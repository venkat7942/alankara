"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SiteProduct } from "@alankara/shared/dto/site";
import { STATES, usd } from "./Card";
import { addToCart, saw } from "./saved";
import WishButton from "./WishButton";

const COUNTRIES = typeof Intl === "undefined" ? null : new Intl.DisplayNames(["en"], { type: "region" });
/** One product: photos, choices and the buttons. In a preview the buttons say why they do nothing. */
export default function ProductView({ p, pages, preview }: { p: SiteProduct; pages: string[]; preview?: boolean }) {
  const router = useRouter(),
    open = p.variants.find((v) => v.buy === "ok") ?? p.variants[0],
    [chosen, setChosen] = useState<Record<string, string>>(open?.options ?? {}),
    [quantity, setQuantity] = useState(1),
    [shot, setShot] = useState(0),
    [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!preview) saw(p.id);
  }, [p.id, preview]);
  const v = p.variants.find((x) => p.options.every((o) => x.options[o.key] === chosen[o.key])),
    image = p.images[shot] ?? p.images[0],
    most = v?.most ?? 0,
    can = v?.buy === "ok";
  function choose(key: string, value: string) {
    // Keeps the other choices when that combination exists, or else takes the nearest one that does.
    const wanted = { ...chosen, [key]: value },
      fits =
        p.variants.find((x) => p.options.every((o) => x.options[o.key] === wanted[o.key])) ??
        p.variants.find((x) => x.options[key] === value && x.buy === "ok") ??
        p.variants.find((x) => x.options[key] === value);
    setChosen(fits?.options ?? wanted);
    setSaid(null);
    setQuantity(1);
    const photo = p.images.findIndex((i) => i.variant_id && i.variant_id === fits?.id);
    if (photo >= 0) setShot(photo);
  }
  function add(now: boolean) {
    if (preview)
      return setSaid({ ok: false, text: "This is a preview. Customers can use this button after you publish." });
    if (!v || !can) return;
    const { total, added } = addToCart(v.id, quantity, most);
    if (now) return router.push("/cart");
    setSaid(
      added
        ? { ok: true, text: total === 1 ? "Added to your cart." : `In your cart: ${total}.` }
        : { ok: false, text: `All ${most} we have are already in your cart.` },
    );
  }
  return (
    <div className="s-product">
      <div className="s-gallery">
        <div className="s-photo">
          {image && (
            <img
              key={image.large}
              src={image.large}
              srcSet={`${image.small} 480w, ${image.medium} 960w, ${image.large} 1600w`}
              sizes="(min-width: 900px) 50vw, 100vw"
              alt={image.alt}
              width={image.width}
              height={image.height}
              fetchPriority="high"
            />
          )}
        </div>
        {p.images.length > 1 && (
          <div className="s-thumbs" role="group" aria-label="Photos">
            {p.images.map((x, i) => (
              <button
                key={x.small}
                type="button"
                aria-label={`Photo ${i + 1}: ${x.alt}`}
                aria-pressed={i === shot}
                onClick={() => setShot(i)}
              >
                <img src={x.small} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="s-buy">
        {p.badge && <span className="s-tag">{p.badge}</span>}
        <h1>{p.name}</h1>
        {p.short && <p className="s-lead">{p.short}</p>}
        <p className="s-cost" aria-live="polite">
          {v?.price_minor != null && (
            <>
              <span className={v.was_minor ? "s-sale" : ""}>{usd(v.price_minor)}</span>{" "}
              {v.was_minor && (
                <s>
                  <span className="s-unseen">Before </span>
                  {usd(v.was_minor)}
                </s>
              )}
            </>
          )}
        </p>
        <p className={can ? "good" : "error"} aria-live="polite">
          {!v
            ? "This combination does not exist."
            : !can
              ? STATES[v.buy]
              : v.left !== null
                ? `Only ${v.left} left`
                : "In stock"}
        </p>
        {p.options.map((o) => (
          <fieldset key={o.key} className="s-option">
            <legend>
              {o.label}: <span>{o.choices.find((c) => c.value === chosen[o.key])?.label}</span>
            </legend>
            {o.choices.map((c) => {
              const out = !p.variants.some(
                (x) => x.options[o.key] === c.value && ["ok", "coming_soon"].includes(x.buy),
              );
              return (
                <label key={c.value} className={out ? "out" : ""}>
                  <input
                    type="radio"
                    name={o.key}
                    checked={chosen[o.key] === c.value}
                    onChange={() => choose(o.key, c.value)}
                  />
                  {c.swatch && <i style={{ background: c.swatch }} />}
                  {c.label}
                  {out && <span className="s-unseen">, sold out</span>}
                </label>
              );
            })}
          </fieldset>
        ))}
        {can && most > 1 && (
          <label className="s-qty">
            Quantity
            <select value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
              {Array.from({ length: most }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
        )}
        <div className="row">
          {can && (
            <>
              <button type="button" className="btn" onClick={() => add(false)}>
                Add to cart
              </button>
              <button type="button" className="btn plain" onClick={() => add(true)}>
                Buy now
              </button>
            </>
          )}
          {!preview && <WishButton id={p.id} name={p.name} words />}
        </div>
        {said && (
          <p className={said.ok ? "good" : "error"} role="status">
            {said.text} {said.ok && <Link href="/cart">Go to your cart</Link>}
          </p>
        )}
        <p className="pre s-text">{p.description}</p>
        <dl className="s-facts">
          {p.facts.map((f) => (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>{f.text}</dd>
            </div>
          ))}
          {p.brand && (
            <div>
              <dt>Brand</dt>
              <dd>{p.brand}</dd>
            </div>
          )}
          <div>
            <dt>Made in</dt>
            <dd>{COUNTRIES?.of(p.origin) ?? p.origin}</dd>
          </div>
          {v && (
            <div>
              <dt>Product code</dt>
              <dd>{v.sku}</dd>
            </div>
          )}
        </dl>
        {p.size_chart && (
          <details className="s-more">
            <summary>Size chart</summary>
            <p className="pre">{p.size_chart}</p>
          </details>
        )}
        {p.care && (
          <details className="s-more" open>
            <summary>Care</summary>
            <p className="pre">{p.care}</p>
          </details>
        )}
        {p.video && (
          <p>
            <a href={p.video} rel="noopener">
              Watch the video
            </a>
          </p>
        )}
        <p className="row">
          {pages.includes("shipping") && <Link href="/pages/shipping">Shipping</Link>}
          {pages.includes("returns") && <Link href="/pages/returns">Returns</Link>}
        </p>
      </div>
    </div>
  );
}
