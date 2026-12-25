"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useConfirm } from "./ConfirmDialog";

export type Option = { value: string; label: string };
type Base = { name: string; label: string; help?: string; required?: boolean; full?: boolean };
export type Field =
  | (Base & {
      type?: "text" | "email" | "password" | "date" | "textarea" | "number" | "money" | "percent" | "attributes";
      value?: string | number | null;
      placeholder?: string;
      min?: number;
      max?: number;
    })
  | (Base & { type: "select"; options: Option[]; value?: string | null; empty?: string })
  | (Base & { type: "checkbox"; value?: boolean })
  | (Base & { type: "checks"; options: Option[]; value?: string[] })
  | (Base & {
      type: "rows";
      columns: Exclude<Field, { type: "rows" }>[];
      rows?: { label?: string; fixed?: Record<string, unknown>; values?: Record<string, string | number> }[];
      addable?: string;
    });
export type ActionProps = {
  path: string;
  method?: "POST" | "PUT" | "DELETE";
  label: string;
  fields?: Field[];
  body?: Record<string, unknown>;
  /** A form that opens is plain. "main" marks it as the next step of its record. */
  tone?: "main" | "plain" | "danger";
  /** Asked in a dialog first. A plain string is the title; the buttons are named after the action. */
  confirm?: string | { title: string; text?: string; action?: string; keep?: string };
  open?: boolean;
  /** One or two lines under the title of an open form. */
  intro?: React.ReactNode;
  submit?: string;
  done?: string;
  once?: boolean;
  go?: string;
  show?: string;
  disabled?: boolean;
  /** For screens that keep their own data: gets the answer, and the page is not loaded again. */
  answered?: (data: unknown) => void;
};

const put = (target: Record<string, unknown>, name: string, value: unknown) => {
  const parts = name.split(".");
  let at = target;
  for (const p of parts.slice(0, -1)) at = (at[p] ??= {}) as Record<string, unknown>;
  at[parts.at(-1)!] = value;
};
class FormProblem extends Error {}
const NOT_SAVED = "Not saved. Check the marked fields.";
/** The checker's own wording is for programmers, so those messages are replaced. */
const plain = (message: string) => (/^(Invalid|Too|Expected)/.test(message) ? "Check this value." : message);
function readValue(f: Exclude<Field, { type: "rows" }>, form: FormData, key: string): unknown {
  const raw = String(form.get(key) ?? "").trim();
  switch (f.type) {
    case "checkbox":
      return form.get(key) === "on";
    case "checks":
      return form.getAll(key).map(String);
    case "number":
      return raw === "" ? null : Number(raw);
    case "money":
    case "percent": {
      if (raw === "") return null;
      const t = raw.replace(/[,₹$%\s]/g, "");
      if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(t)) throw new FormProblem("Enter a number like 12.50.");
      return Math.round(Number(t) * 100);
    }
    case "attributes":
      return Object.fromEntries(
        raw
          .split(/[,\n]/)
          .map((x) => x.split(":").map((y) => y.trim()))
          .filter((x) => x[0] && x[1])
          .map(([k, v]) => [k, v]),
      );
    default:
      return raw === "" && (f.type === "date" || f.type === "select") ? null : raw;
  }
}
const shown = (f: { type?: string; value?: unknown }) =>
  f.value == null
    ? ""
    : f.type === "money" || f.type === "percent"
      ? (Number(f.value) / 100).toFixed(2)
      : f.type === "attributes"
        ? Object.entries(f.value as object)
            .map(([k, v]) => `${k}: ${v}`)
            .join(", ")
        : String(f.value);

function Control({ field: f, name, error }: { field: Exclude<Field, { type: "rows" }>; name: string; error?: string }) {
  const id = useId(),
    problem = error && (
      <span id={`${id}-error`} className="error small">
        {error}
      </span>
    ),
    state = {
      "aria-invalid": error ? true : undefined,
      "aria-describedby":
        [f.help && f.type !== "checkbox" && f.type !== "checks" && `${id}-help`, error && `${id}-error`]
          .filter(Boolean)
          .join(" ") || undefined,
    };
  if (f.type === "checkbox")
    return (
      <div className={`field ${f.full ? "full" : ""}`}>
        <label className="check">
          <input type="checkbox" name={name} defaultChecked={f.value} {...state} />
          {f.label}
        </label>
        {problem}
      </div>
    );
  if (f.type === "checks")
    return (
      <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>{f.label}</legend>
        <div className="row">
          {f.options.map((o) => (
            <label key={o.value} className="check">
              <input
                type="checkbox"
                name={name}
                value={o.value}
                defaultChecked={f.value?.includes(o.value)}
                {...state}
              />
              {o.label}
            </label>
          ))}
        </div>
        {problem}
      </fieldset>
    );
  const common = { id, name, required: f.required, ...state };
  return (
    <div className={`field ${f.full || f.type === "textarea" ? "full" : ""}`}>
      <label htmlFor={id}>{f.label}</label>
      {f.type === "select" ? (
        <select {...common} defaultValue={f.value ?? ""}>
          {(f.empty !== undefined || !f.value) && (
            <option value="" disabled={f.required}>
              {f.empty ?? "Choose"}
            </option>
          )}
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : f.type === "textarea" ? (
        <textarea {...common} defaultValue={shown(f)} placeholder={f.placeholder} />
      ) : (
        <input
          {...common}
          type={f.type === "money" || f.type === "percent" || f.type === "attributes" ? "text" : (f.type ?? "text")}
          inputMode={f.type === "money" || f.type === "percent" ? "decimal" : undefined}
          defaultValue={shown(f)}
          placeholder={f.placeholder}
          min={f.min}
          max={f.max}
          step={f.type === "number" ? "any" : undefined}
          autoComplete={f.type === "password" ? "new-password" : f.type === "email" ? "email" : "off"}
        />
      )}
      {f.help && <small id={`${id}-help`}>{f.help}</small>}
      {problem}
    </div>
  );
}
/** One form or button that calls one API route, shows its answer and refreshes the page. */
export default function ActionForm({
  path,
  method = "POST",
  label,
  fields = [],
  body,
  tone,
  confirm: question,
  open,
  intro,
  submit,
  done,
  once,
  go,
  show,
  disabled,
  answered,
}: ActionProps) {
  const router = useRouter(),
    id = useId();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null),
    [version, setVersion] = useState(0),
    [answer, setAnswer] = useState(""),
    [expanded, setExpanded] = useState(false);
  const [extra, setExtra] = useState<Record<string, number>>({});
  const key = useRef<string>(""),
    element = useRef<HTMLFormElement>(null);
  const [ask, dialog] = useConfirm(),
    [refreshing, startRefresh] = useTransition(),
    locked = busy || refreshing;
  const [errors, setErrors] = useState<Record<string, string>>({}),
    [failures, setFailures] = useState(0);
  // Inputs keep their own text, so they are drawn again when newer data arrives, unless someone is typing.
  const latest = JSON.stringify(fields.map((f) => [f.name, f.type === "rows" ? f.rows : f.value])),
    [drawn, setDrawn] = useState(latest),
    [typed, setTyped] = useState(false);
  if (drawn !== latest && !typed) {
    setDrawn(latest);
    setVersion((v) => v + 1);
  }
  useEffect(() => {
    if (failures) element.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failures]);
  function fail(found: Record<string, string>, text: string) {
    setErrors(found);
    setMessage({ ok: false, text });
    setFailures((n) => n + 1);
  }
  function edited(e: React.FormEvent<HTMLFormElement>) {
    const { name } = e.target as unknown as HTMLInputElement;
    setTyped(true);
    if (errors[name]) setErrors(Object.fromEntries(Object.entries(errors).filter(([k]) => k !== name)));
  }
  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked) return;
    const form = new FormData(e.currentTarget),
      payload: Record<string, unknown> = structuredClone(body ?? {}),
      found: Record<string, string> = {},
      // Where each answer path is on screen. Empty rows are not sent, so row numbers can differ.
      places = new Map<string, string>();
    const readField = (f: Exclude<Field, { type: "rows" }>, name: string) => {
      try {
        return readValue(f, form, name);
      } catch (x) {
        if (!(x instanceof FormProblem)) throw x;
        found[name] = x.message;
        return null;
      }
    };
    for (const f of fields) {
      if (f.type !== "rows") {
        put(payload, f.name, readField(f, f.name));
        places.set(f.name, f.name);
        continue;
      }
      const given = f.rows?.length ?? 0,
        total = given + (extra[f.name] ?? (given ? 0 : 1));
      const sent = Array.from({ length: total }, (_, i) => ({
        i,
        row: {
          ...f.rows?.[i]?.fixed,
          ...Object.fromEntries(
            f.columns.map((c) => [
              c.name,
              readField(c, `${f.name}.${i}.${c.name}`) ?? (c.type === "number" && f.rows ? 0 : null),
            ]),
          ),
        } as Record<string, unknown>,
      })).filter(
        ({ i, row }) => i < given || f.columns.some((c) => c.required && row[c.name] !== null && row[c.name] !== ""),
      );
      put(
        payload,
        f.name,
        sent.map((x) => x.row),
      );
      sent.forEach(({ i }, n) =>
        f.columns.forEach((c) => places.set(`${f.name}.${n}.${c.name}`, `${f.name}.${i}.${c.name}`)),
      );
    }
    if (Object.keys(found).length) return fail(found, NOT_SAVED);
    if (question) {
      const q = typeof question === "string" ? { title: question } : question;
      if (!(await ask({ action: submit ?? label, danger: tone === "danger", ...q }))) return;
    }
    // The same key is used until it succeeds, so pressing twice or retrying after a lost answer counts once.
    if (once) payload.idempotency_key = key.current ||= crypto.randomUUID();
    setBusy(true);
    setMessage(null);
    setErrors({});
    let ok = false,
      data: Record<string, unknown> = {},
      text = "The server could not be reached. Check your connection and try again.";
    try {
      const res = await fetch(`/api/v1${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await res.json().catch(() => ({}));
      ok = res.ok;
      data = result.data ?? {};
      text = ok ? (done ?? "Saved.") : (result.error?.message ?? text);
      if (!ok && Array.isArray(result.error?.details))
        for (const d of result.error.details as { path: string; message: string }[]) {
          const name = places.get(d.path);
          if (name) found[name] ??= plain(d.message);
        }
      if (res.status === 401) return router.push("/login");
    } catch {
      /* the message above explains it */
    }
    setBusy(false);
    if (!ok) return fail(found, Object.keys(found).length ? NOT_SAVED : text);
    setMessage({ ok, text });
    key.current = "";
    if (show && data[show]) setAnswer(String(data[show]));
    if (go) return router.push(go.replace(/\{(\w+)\}/g, (_, k) => String(data[k])));
    if (!open && !show) setExpanded(false);
    // The button stays locked, and the inputs change together with the page, so old values never come back.
    startRefresh(() => {
      if (answered) answered(data);
      else router.refresh();
      setVersion((v) => v + 1);
      setTyped(false);
      setExtra({});
    });
  }
  const result = (
    <>
      {message && (
        <p className={message.ok ? "good" : "error"} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
      {answer && <p className="box small pre">{answer}</p>}
    </>
  );
  const inside = (
    <div className="stack" key={version}>
      <div className="fields">
        {fields.map((f) =>
          f.type !== "rows" ? (
            <Control key={f.name} field={f} name={f.name} error={errors[f.name]} />
          ) : (
            <div key={f.name} className="full lines">
              <span className="strong">{f.label}</span>
              {Array.from({ length: (f.rows?.length ?? 0) + (extra[f.name] ?? (f.rows?.length ? 0 : 1)) }, (_, i) => (
                <div key={i} className="line">
                  {f.rows?.[i]?.label && <span className="what">{f.rows[i].label}</span>}
                  {f.columns.map((c) => (
                    <Control
                      key={c.name}
                      name={`${f.name}.${i}.${c.name}`}
                      error={errors[`${f.name}.${i}.${c.name}`]}
                      field={
                        (f.rows?.[i]?.values?.[c.name] !== undefined
                          ? { ...c, value: f.rows[i].values[c.name] }
                          : c) as typeof c
                      }
                    />
                  ))}
                </div>
              ))}
              {f.addable && (
                <div>
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setTyped(true);
                      setExtra((x) => ({ ...x, [f.name]: (x[f.name] ?? (f.rows?.length ? 0 : 1)) + 1 }));
                    }}
                  >
                    {f.addable}
                  </button>
                </div>
              )}
            </div>
          ),
        )}
      </div>
      {result}
      <div>
        <button className={`btn ${tone ?? "main"}`} disabled={locked || disabled}>
          {busy ? "Working" : (submit ?? label)}
        </button>
      </div>
    </div>
  );
  if (!fields.length)
    return (
      <form onSubmit={run} className="stack tight" style={{ justifyItems: "start" }}>
        <button className={`btn ${tone ?? "main"}`} disabled={locked || disabled}>
          {busy ? "Working" : label}
        </button>
        {result}
        {dialog}
      </form>
    );
  if (open)
    return (
      <form ref={element} onSubmit={run} onChange={edited} aria-labelledby={id}>
        <h2 id={id} style={{ marginBottom: "1rem" }}>
          {label}
        </h2>
        {intro && (
          <p className="soft" style={{ marginBottom: "1rem" }}>
            {intro}
          </p>
        )}
        {inside}
        {dialog}
      </form>
    );
  return (
    <form ref={element} onSubmit={run} onChange={edited} style={expanded ? { width: "100%" } : undefined}>
      <details className="form" open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary className={`btn ${tone ?? "plain"}`}>{label}</summary>
        {inside}
      </details>
      {!expanded && message?.ok && result}
      {dialog}
    </form>
  );
}
