"use client";
import Link from "next/link";
import { useId, useState } from "react";
import type { ConfirmCard, Part } from "@alankara/shared/dto/assistant";
import { send } from "@/client/send";
import ActionForm, { type Field } from "../ActionForm";
import { useConfirm } from "../ConfirmDialog";
import { Facts, Status } from "../ui";
import { useAssistant } from "./Assistant";

/** Pages of the admin open here. The website, files and other sites open beside it. */
export function Go({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return href.startsWith("/admin") ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} target="_blank" rel="noopener">
      {children}
    </a>
  );
}
type Of<K extends Part["kind"]> = Extract<Part, { kind: K }>;
function PartTable({ part: p }: { part: Of<"table"> }) {
  const pictures = p.rows.some((r) => r.photo);
  return (
    <div className="stack tight">
      <h3>{p.title}</h3>
      {p.rows.length ? (
        <table className="told" role="table">
          <thead role="rowgroup">
            <tr role="row">
              {pictures && (
                <th role="columnheader">
                  <span className="unseen">Photo</span>
                </th>
              )}
              {p.columns.map((c) => (
                <th key={c.label} role="columnheader" className={c.right ? "r" : ""}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {p.rows.map((r, i) => (
              <tr key={r.href ?? i} role="row" className={r.alert ? "alert" : ""}>
                {pictures && (
                  <td role="cell" className="picture">
                    {r.photo ? (
                      <img className="thumb" src={r.photo} alt="" loading="lazy" />
                    ) : (
                      <span className="unseen">No photo</span>
                    )}
                  </td>
                )}
                {r.cells.map((c, n) => (
                  <td key={n} role="cell" data-label={p.columns[n]!.label} className={p.columns[n]!.right ? "r" : ""}>
                    {n === 0 && r.href ? <Go href={r.href}>{c}</Go> : c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="soft">{p.empty}</p>
      )}
      {p.more && (
        <p>
          <Go href={p.more.href}>{p.more.label}</Go>
        </p>
      )}
    </div>
  );
}
function Bars({ part: p }: { part: Of<"chart"> }) {
  const most = Math.max(1, ...p.bars.map((b) => Math.abs(b.value)));
  return (
    <div className="stack tight">
      <h3>{p.title}</h3>
      <ul className="bars">
        {p.bars.map((b) => (
          <li key={b.label}>
            <span>{b.href ? <Go href={b.href}>{b.label}</Go> : b.label}</span>
            <b className="num">{b.shown}</b>
            <i
              aria-hidden="true"
              className={b.value < 0 ? "minus" : ""}
              style={{ width: `${(Math.abs(b.value) / most) * 100}%` }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
/** One exact change. It shows what will be stored, lets the person correct it, and does it once. */
function Card({ card: c }: { card: ConfirmCard }) {
  const { update } = useAssistant();
  const [busy, setBusy] = useState(""),
    [problem, setProblem] = useState(""),
    [ask, dialog] = useConfirm();
  const waits = c.status === "proposed" || c.status === "failed";
  async function act(what: "confirm" | "cancel") {
    if (busy) return;
    if (
      what === "confirm" &&
      c.level === "high" &&
      !(await ask({
        title: `${c.title}?`,
        text: c.warnings[0] ?? "Check the values once more. This is hard to take back.",
        action: c.action,
      }))
    )
      return;
    setBusy(what);
    setProblem("");
    const r = await send<ConfirmCard>(
      "POST",
      `/assistant/actions/${c.id}/${what}`,
      what === "confirm" ? { fingerprint: c.fingerprint, sure: c.level === "high" } : {},
    );
    setBusy("");
    if (r.ok) update(r.data);
    else setProblem(r.message);
  }
  return (
    <section className={`card ${c.status}`} aria-label={c.title}>
      <h3>{c.title}</h3>
      {c.facts.length > 0 && <Facts items={c.facts} />}
      {c.table && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {c.table.columns.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((x, n) => (
                    <td key={n}>{x}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {waits &&
        c.warnings.map((w) => (
          <p key={w} className="warn">
            {w}
          </p>
        ))}
      {c.status === "running" && <p role="status">This is being done. Look again in a moment.</p>}
      {c.status === "cancelled" && <p className="soft">Put away. Nothing was changed.</p>}
      {c.status === "failed" && <p className="error">Not done. {c.result?.text}</p>}
      {c.status === "done" && c.result && (
        <p className="good" role="status">
          {c.result.text} {c.result.href && <Go href={c.result.href}>{c.result.label ?? "Open"}</Go>}
        </p>
      )}
      {waits && (
        <>
          {c.fields.length > 0 && (
            <ActionForm
              key={c.fingerprint}
              path={`/assistant/actions/${c.id}`}
              method="PUT"
              label="Change values"
              submit="Use these values"
              done="Changed. Check the card, then confirm."
              fields={c.fields as Field[]}
              answered={(d) => update(d as ConfirmCard)}
            />
          )}
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          <div className="row">
            <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act("confirm")}>
              {busy === "confirm" ? "Working" : c.status === "failed" ? "Try again" : c.action}
            </button>
            <button type="button" className="btn plain" disabled={Boolean(busy)} onClick={() => act("cancel")}>
              Put away
            </button>
            {c.form && <Go href={c.form}>Open the full form</Go>}
          </div>
        </>
      )}
      {dialog}
    </section>
  );
}
/** One question of a job, as a small form. An older one stays as the plain question it was. */
function Ask({ part: p, live }: { part: Of<"ask">; live: boolean }) {
  const { ask, busy } = useAssistant(),
    id = useId();
  if (!live) return <p>{p.text}</p>;
  const tell = (label: string, say: string) => (
    <button type="button" className="link" disabled={busy} onClick={() => ask(say)}>
      {label}
    </button>
  );
  return (
    <form
      className="card asks"
      aria-label={p.title}
      onSubmit={(e) => {
        e.preventDefault();
        const said = String(new FormData(e.currentTarget).get("answer") ?? "").trim();
        if (said) ask(said);
      }}
    >
      <h3>{p.title}</h3>
      {p.known.length > 0 && <Facts items={p.known} />}
      {p.problem && (
        <p className="error" role="alert">
          {p.problem}
        </p>
      )}
      {p.input === "pick" ? (
        <p className="strong" id={id}>
          {p.text}
        </p>
      ) : (
        <label className="strong" htmlFor={id}>
          {p.text}
        </label>
      )}
      {p.options.length > 0 && (
        <div className="chips">
          {p.options.map((o, i) => (
            <button
              key={o.say}
              type="button"
              className="chip"
              disabled={busy}
              data-answer={p.input === "pick" && !i ? "" : undefined}
              aria-describedby={p.input === "pick" ? id : undefined}
              onClick={() => ask(o.say)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {p.input !== "pick" && (
        <div className="reply">
          <input
            id={id}
            name="answer"
            data-answer=""
            type={p.input === "date" ? "date" : "text"}
            inputMode={p.input === "number" ? "numeric" : p.input === "money" ? "decimal" : undefined}
            maxLength={200}
            autoComplete="off"
            disabled={busy}
            required
          />
          <button className="btn" disabled={busy}>
            Next
          </button>
        </div>
      )}
      <div className="row">
        {p.skip && tell(p.skip, p.skip)}
        {p.back && tell("Back", "Back")}
        {tell("Stop", "Stop")}
        {p.href && <Go href={p.href}>Open the full form</Go>}
      </div>
    </form>
  );
}
/** Every kind of thing a conversation can show. What is not in this list cannot be shown. */
export default function PartView({ part: p, live }: { part: Part; live: boolean }) {
  const { ask, busy } = useAssistant();
  switch (p.kind) {
    case "text":
      return <p className="pre">{p.text}</p>;
    case "file":
      return <p className="strong">{p.name}</p>;
    case "table":
      return <PartTable part={p} />;
    case "chart":
      return <Bars part={p} />;
    case "facts":
      return (
        <div className="stack tight">
          <div className="row">
            <h3>{p.href ? <Go href={p.href}>{p.title}</Go> : p.title}</h3>
            {p.status && <Status entity={p.status.entity} value={p.status.value} />}
          </div>
          <Facts items={p.rows} />
        </div>
      );
    case "links":
      return (
        <p className="row">
          {p.links.map((l) => (
            <Go key={l.href + l.label} href={l.href} className="btn plain">
              {l.label}
            </Go>
          ))}
        </p>
      );
    case "choices":
      return (
        <div className="stack tight">
          <p>{p.text}</p>
          <div className="chips">
            {p.options.map((o) => (
              <button key={o.say} type="button" className="chip" disabled={busy || !live} onClick={() => ask(o.say)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      );
    case "draft":
      return (
        <section className="card" aria-label={p.title}>
          <h3>{p.title}</h3>
          {p.known.length > 0 && <Facts items={p.known} />}
          {p.warnings.map((w) => (
            <p key={w} className="warn">
              {w}
            </p>
          ))}
          {p.missing.length > 0 && (
            <div>
              <p className="strong">Still needed</p>
              <ul className="needs">
                {p.missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          <p>
            Saved as a draft. <Go href={p.href}>Go on in the form</Go>
          </p>
        </section>
      );
    case "ask":
      return <Ask part={p} live={live} />;
    case "confirm":
      return <Card card={p} />;
    case "notice":
      return (
        <p className={p.tone === "error" ? "error" : "soft"} role={p.tone === "error" ? "alert" : undefined}>
          {p.text} {p.href && <Go href={p.href}>{p.label ?? "Open"}</Go>}
        </p>
      );
  }
}
