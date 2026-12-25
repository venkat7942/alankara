"use client";
import { useId, useState, type ReactNode } from "react";

type Base = { label: ReactNode; name: string; error?: string; help?: string; hideLabel?: boolean; required?: boolean };
const parts = (id: string, p: Base) => ({
  attributes: {
    id,
    "data-field": p.name,
    "aria-invalid": p.error ? true : undefined,
    "aria-describedby": [p.help && `${id}-h`, p.error && `${id}-e`].filter(Boolean).join(" ") || undefined,
  },
  after: (
    <>
      {p.help && <small id={`${id}-h`}>{p.help}</small>}
      {p.error && (
        <span id={`${id}-e`} className="error small">
          {p.error}
        </span>
      )}
    </>
  ),
});
function Label({ id, p }: { id: string; p: Base }) {
  return (
    <label htmlFor={id} className={p.hideLabel ? "unseen" : undefined}>
      {p.label}
      {p.required && <span className="must"> (needed)</span>}
    </label>
  );
}
export function Text({
  value,
  change,
  long,
  max,
  type = "text",
  full,
  placeholder,
  list,
  auto,
  ...p
}: Base & {
  value: string;
  change: (v: string) => void;
  long?: boolean;
  max?: number;
  type?: string;
  full?: boolean;
  placeholder?: string;
  list?: string[];
  /** What the browser may fill in, such as "email". */
  auto?: string;
}) {
  const id = useId(),
    { attributes, after } = parts(id, p);
  return (
    <div className={`field ${long || full ? "full" : ""}`}>
      <Label id={id} p={p} />
      {long ? (
        <textarea {...attributes} value={value} maxLength={max} onChange={(e) => change(e.target.value)} />
      ) : (
        <input
          {...attributes}
          type={type}
          value={value}
          maxLength={max}
          placeholder={placeholder}
          autoComplete={auto}
          list={list && `${id}-l`}
          onChange={(e) => change(e.target.value)}
        />
      )}
      {list && (
        <datalist id={`${id}-l`}>
          {list.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      )}
      {after}
    </div>
  );
}
export function Pick({
  value,
  change,
  options,
  empty,
  ...p
}: Base & {
  value: string;
  change: (v: string) => void;
  options: { value: string; label: string }[];
  empty?: string;
}) {
  const id = useId(),
    { attributes, after } = parts(id, p);
  return (
    <div className="field">
      <Label id={id} p={p} />
      <select {...attributes} value={value} onChange={(e) => change(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {after}
    </div>
  );
}
export function Tick({ value, change, ...p }: Base & { value: boolean; change: (v: boolean) => void }) {
  const id = useId(),
    { attributes, after } = parts(id, p);
  return (
    <div className="field">
      <label className="check">
        <input {...attributes} type="checkbox" checked={value} onChange={(e) => change(e.target.checked)} />
        <span className={p.hideLabel ? "unseen" : undefined}>{p.label}</span>
      </label>
      {after}
    </div>
  );
}
/** Numbers keep the text as typed. Only a number that can be read is passed on; `null` means empty. */
export function Num({
  value,
  change,
  money,
  min = 0,
  ...p
}: Base & { value: number | null; change: (v: number | null) => void; money?: boolean; min?: number }) {
  const id = useId(),
    show = (v: number | null) => (v === null ? "" : money ? (v / 100).toFixed(2) : String(v)),
    [text, setText] = useState(show(value)),
    [known, setKnown] = useState(value),
    [bad, setBad] = useState("");
  if (known !== value) {
    setKnown(value);
    setText(show(value));
    setBad("");
  }
  const { attributes, after } = parts(id, { ...p, error: bad || p.error });
  return (
    <div className="field">
      <Label id={id} p={p} />
      <input
        {...attributes}
        type="text"
        inputMode={money ? "decimal" : "numeric"}
        value={text}
        onChange={(e) => {
          const t = e.target.value,
            plain = t.replace(/[,$₹\s]/g, "");
          setText(t);
          const fits = money ? /^\d{1,9}(\.\d{0,2})?$/.test(plain) : /^\d{1,7}$/.test(plain);
          if (plain !== "" && !fits) return setBad(money ? "Enter a price like 79.99." : "Enter a whole number.");
          const n = plain === "" ? null : money ? Math.round(Number(plain) * 100) : Number(plain);
          if (n !== null && n < min) return setBad(`Enter ${money ? show(min) : min} or more.`);
          setBad("");
          setKnown(n);
          change(n);
        }}
        onBlur={() => !bad && setText(show(known))}
      />
      {after}
    </div>
  );
}
/** A list of words, separated by commas. */
export function Words({ value, change, ...p }: Base & { value: string[]; change: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <Text
      {...p}
      full
      value={text}
      change={(t) => {
        setText(t);
        change([
          ...new Set(
            t
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean),
          ),
        ]);
      }}
    />
  );
}
/** A moment in the clock of this computer, sent with its time zone. */
export function Moment({ value, change, ...p }: Base & { value: string | null; change: (v: string | null) => void }) {
  const local = (v: string | null) => {
    if (!v) return "";
    const d = new Date(v);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };
  return (
    <Text
      {...p}
      type="datetime-local"
      value={local(value)}
      change={(v) => change(v ? new Date(v).toISOString() : null)}
    />
  );
}
