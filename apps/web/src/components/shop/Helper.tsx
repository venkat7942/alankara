"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { HelperAnswer } from "@alankara/shared/dto/assistant";
import { send } from "@/client/send";
import { usd } from "./Card";
import { addToCart } from "./saved";

type Said = { role: "user"; text: string } | ({ role: "assistant"; failed?: boolean } & HelperAnswer);
const IDEAS = ["Help me choose a gift", "Which sarees suit a wedding?", "Where is my order?", "How do returns work?"];
/** Puts one exact piece in the cart, only when the customer presses the button. */
function Add({ item: a }: { item: HelperAnswer["add"][number] }) {
  const [done, setDone] = useState("");
  return (
    <div>
      <button
        type="button"
        className="btn"
        onClick={() => {
          const { added, total } = addToCart(a.variant_id, a.quantity, a.most);
          setDone(added ? `Added. ${total} in your cart.` : `You already have the last ${total} in your cart.`);
        }}
      >
        Add {a.quantity > 1 ? `${a.quantity} × ` : ""}
        {a.name} to cart
      </button>
      {done && (
        <p role="status">
          {done} <Link href="/cart">Open cart</Link>
        </p>
      )}
    </div>
  );
}
/** The shop's helper. It knows what the website shows and nothing else. */
export default function Helper() {
  const [open, setOpen] = useState(false),
    [said, setSaid] = useState<Said[]>([]),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    box = useRef<HTMLTextAreaElement>(null),
    button = useRef<HTMLButtonElement>(null),
    last = useRef<HTMLDivElement>(null),
    id = useId();
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  useEffect(() => {
    last.current?.scrollIntoView({ block: "nearest" });
  }, [said]);
  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const next: Said[] = [...said, { role: "user", text: q }];
    setSaid(next);
    setText("");
    setBusy(true);
    const r = await send<HelperAnswer>("POST", "/site/assistant", {
      messages: next
        .filter((m) => m.text && !("failed" in m && m.failed))
        .slice(-15)
        .map((m) => ({ role: m.role, text: m.text.slice(0, 1000) })),
    });
    setBusy(false);
    setSaid([
      ...next,
      r.ok
        ? { role: "assistant", ...r.data }
        : { role: "assistant", failed: true, text: r.message, products: [], add: [], links: [] },
    ]);
  }
  const close = () => {
    setOpen(false);
    setTimeout(() => button.current?.focus());
  };
  if (!open)
    return (
      <button ref={button} type="button" className="btn s-ask" onClick={() => setOpen(true)}>
        Ask us
      </button>
    );
  return (
    <aside className="s-helper" aria-label="Ask us" onKeyDown={(e) => e.key === "Escape" && close()}>
      <header className="row between">
        <h2>Ask us</h2>
        <button type="button" className="link" onClick={close}>
          Close
        </button>
      </header>
      <div className="s-talk" role="log" aria-label="Conversation" aria-busy={busy}>
        {!said.length && (
          <>
            <p>This is an automatic helper. It knows our products and pages. It cannot see orders or payments.</p>
            <div className="s-ideas">
              {IDEAS.map((i) => (
                <button key={i} type="button" className="btn plain" onClick={() => ask(i)}>
                  {i}
                </button>
              ))}
            </div>
          </>
        )}
        {said.map((m, i) => (
          <div
            key={i}
            ref={i === said.length - 1 ? last : undefined}
            className={m.role === "user" ? "s-mine-said" : "s-said"}
          >
            <span className="s-unseen">{m.role === "user" ? "You" : "Helper"}</span>
            <p className={m.role === "assistant" && m.failed ? "error pre" : "pre"}>{m.text}</p>
            {m.role === "assistant" && (
              <>
                {m.products.length > 0 && (
                  <ul className="s-offers">
                    {m.products.map((p) => (
                      <li key={p.id}>
                        <Link href={`/products/${p.slug}`}>
                          {p.image && <img src={p.image.small} alt="" width={72} height={72} loading="lazy" />}
                          <span>
                            {p.name}
                            {p.from_minor !== null && (
                              <>
                                <br />
                                {p.to_minor !== p.from_minor && "From "}
                                {usd(p.from_minor)}
                              </>
                            )}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                {m.add.map((a) => (
                  <Add key={a.variant_id} item={a} />
                ))}
                {m.links.map((l) => (
                  <p key={l.href}>
                    <Link href={l.href}>{l.label}</Link>
                  </p>
                ))}
              </>
            )}
          </div>
        ))}
        {busy && <p className="soft">Looking…</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <label htmlFor={id} className="s-unseen">
          Your question
        </label>
        <textarea
          ref={box}
          id={id}
          rows={2}
          maxLength={1000}
          value={text}
          placeholder="What are you looking for?"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            ask(text);
          }}
        />
        <button className="btn" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
    </aside>
  );
}
