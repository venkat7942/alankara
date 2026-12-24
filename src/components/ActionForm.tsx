"use client";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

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
  tone?: "plain" | "danger";
  confirm?: string;
  open?: boolean;
  submit?: string;
  done?: string;
  once?: boolean;
  go?: string;
  show?: string;
  disabled?: boolean;
};

const put = (target: Record<string, unknown>, name: string, value: unknown) => {
  const parts = name.split(".");
  let at = target;
  for (const p of parts.slice(0, -1)) at = (at[p] ??= {}) as Record<string, unknown>;
  at[parts.at(-1)!] = value;
};
class FormProblem extends Error {}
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
      if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(t)) throw new FormProblem(`${f.label}: enter a number like 12.50.`);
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

function Control({ field: f, name }: { field: Exclude<Field, { type: "rows" }>; name: string }) {
  if (f.type === "checkbox")
    return (
      <label className={`check ${f.full ? "full" : ""}`}>
        <input type="checkbox" name={name} defaultChecked={f.value} />
        {f.label}
      </label>
    );
  if (f.type === "checks")
    return (
      <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>{f.label}</legend>
        <div className="row">
          {f.options.map((o) => (
            <label key={o.value} className="check">
              <input type="checkbox" name={name} value={o.value} defaultChecked={f.value?.includes(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  const common = { name, required: f.required };
  return (
    <label className={`field ${f.full || f.type === "textarea" ? "full" : ""}`}>
      {f.label}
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
      {f.help && <small>{f.help}</small>}
    </label>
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
  submit,
  done,
  once,
  go,
  show,
  disabled,
}: ActionProps) {
  const router = useRouter(),
    id = useId();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null),
    [version, setVersion] = useState(0),
    [answer, setAnswer] = useState(""),
    [expanded, setExpanded] = useState(false);
  const [extra, setExtra] = useState<Record<string, number>>({});
  const key = useRef<string>("");
  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || (question && !window.confirm(question))) return;
    const form = new FormData(e.currentTarget),
      payload: Record<string, unknown> = structuredClone(body ?? {});
    try {
      for (const f of fields) {
        if (f.type !== "rows") {
          put(payload, f.name, readValue(f, form, f.name));
          continue;
        }
        const total = (f.rows?.length ?? 0) + (extra[f.name] ?? (f.rows?.length ? 0 : 1));
        put(
          payload,
          f.name,
          Array.from({ length: total }, (_, i) => ({
            ...f.rows?.[i]?.fixed,
            ...Object.fromEntries(
              f.columns.map((c) => [
                c.name,
                readValue(c, form, `${f.name}.${i}.${c.name}`) ?? (c.type === "number" && f.rows ? 0 : null),
              ]),
            ),
          })).filter(
            (r, i) =>
              i < (f.rows?.length ?? 0) ||
              f.columns.some(
                (c) => c.required && r[c.name as never] !== null && (r[c.name as never] as unknown) !== "",
              ),
          ),
        );
      }
    } catch (x) {
      if (x instanceof FormProblem) return setMessage({ ok: false, text: x.message });
      throw x;
    }
    // The same key is used until it succeeds, so pressing twice or retrying after a lost answer counts once.
    if (once) payload.idempotency_key = key.current ||= crypto.randomUUID();
    setBusy(true);
    setMessage(null);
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
      if (res.status === 401) return router.push("/login");
    } catch {
      /* the message above explains it */
    }
    setBusy(false);
    setMessage({ ok, text });
    if (!ok) return;
    key.current = "";
    if (show && data[show]) setAnswer(String(data[show]));
    if (go) return router.push(go.replace(/\{(\w+)\}/g, (_, k) => String(data[k])));
    setVersion((v) => v + 1);
    setExtra({});
    if (!open && !show) setExpanded(false);
    router.refresh();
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
            <Control key={f.name} field={f} name={f.name} />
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
                    onClick={() => setExtra((x) => ({ ...x, [f.name]: (x[f.name] ?? (f.rows?.length ? 0 : 1)) + 1 }))}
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
        <button className={`btn ${tone ?? ""}`} disabled={busy || disabled}>
          {busy ? "Working" : (submit ?? label)}
        </button>
      </div>
    </div>
  );
  if (!fields.length)
    return (
      <form onSubmit={run} className="stack tight" style={{ justifyItems: "start" }}>
        <button className={`btn ${tone ?? ""}`} disabled={busy || disabled}>
          {busy ? "Working" : label}
        </button>
        {result}
      </form>
    );
  if (open)
    return (
      <form onSubmit={run} aria-labelledby={id}>
        <h2 id={id} style={{ marginBottom: "1rem" }}>
          {label}
        </h2>
        {inside}
      </form>
    );
  return (
    <form onSubmit={run} style={expanded ? { width: "100%" } : undefined}>
      <details className="form" open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary className={`btn ${tone ?? "plain"}`}>{label}</summary>
        {inside}
      </details>
      {!expanded && message?.ok && result}
    </form>
  );
}
