"use client";
import { useId } from "react";
import type { FieldRow } from "@alankara/shared/dto/catalog";
import { visible, type Value, type Values } from "@alankara/shared/utilities/fields";

/** Fields from Configurations. The same component draws them for products, suppliers, orders and shipments. */
export default function DetailsForm({
  fields,
  values,
  errors,
  change,
  sections,
}: {
  fields: FieldRow[];
  values: Values;
  errors: Record<string, string>;
  change: (key: string, value: Value | null) => void;
  /** The order of the sections, with hidden ones left out. Sections not named here come last. */
  sections?: { key: string; hidden: boolean }[];
}) {
  const asked = fields.filter(
    (f) => !f.makes_variants && (f.active || values[f.key] !== undefined) && visible(f, values),
  );
  const names = [...new Set(asked.map((f) => f.section))],
    place = (n: string) => {
      const at = sections?.findIndex((s) => s.key === n) ?? -1;
      return at < 0 ? 100 : at;
    };
  const shown = names
    .filter((n) => {
      // A hidden section comes back when it holds a mandatory field, so nothing can become impossible to finish.
      const hidden = sections?.find((s) => s.key === n)?.hidden;
      return !hidden || asked.some((f) => f.section === n && f.required);
    })
    .sort((a, b) => place(a) - place(b));
  return shown.map((name) => (
    <fieldset key={name} className="group">
      <legend>{name}</legend>
      <div className="fields">
        {asked
          .filter((f) => f.section === name)
          .map((f) => (
            <Answer
              key={f.id}
              field={f}
              value={values[f.key]}
              error={errors[`details.${f.key}`]}
              change={(v) => change(f.key, v)}
            />
          ))}
      </div>
    </fieldset>
  ));
}
export function Answer({
  field: f,
  value,
  error,
  change,
}: {
  field: FieldRow;
  value: Value | undefined;
  error?: string;
  change: (v: Value | null) => void;
}) {
  const id = useId(),
    list = Array.isArray(value) ? value : value === undefined ? [] : [String(value)],
    choices = f.choices.filter((c) => c.active || list.includes(c.value)),
    common = {
      id,
      "data-field": `details.${f.key}`,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": [f.help && `${id}-h`, error && `${id}-e`].filter(Boolean).join(" ") || undefined,
    },
    label = (
      <>
        {f.label}
        {f.required && <span className="must"> (needed)</span>}
        {f.unit && <span className="soft"> in {f.unit}</span>}
      </>
    ),
    after = (
      <>
        {f.help && <small id={`${id}-h`}>{f.help}</small>}
        {error && (
          <span id={`${id}-e`} className="error small">
            {error}
          </span>
        )}
      </>
    );
  if (f.kind === "multi_choice")
    return (
      <fieldset className="field full bare" data-field={`details.${f.key}`} tabIndex={-1}>
        <legend>{label}</legend>
        <div className="chips">
          {choices.map((c) => (
            <label key={c.value} className="chip">
              <input
                type="checkbox"
                checked={list.includes(c.value)}
                onChange={(e) => {
                  const next = e.target.checked ? [...list, c.value] : list.filter((x) => x !== c.value);
                  change(next.length ? next : null);
                }}
              />
              {c.label}
            </label>
          ))}
        </div>
        {after}
      </fieldset>
    );
  if (f.kind === "yes_no")
    return (
      <div className="field">
        <label className="check">
          <input {...common} type="checkbox" checked={value === true} onChange={(e) => change(e.target.checked)} />
          <span>{label}</span>
        </label>
        {after}
      </div>
    );
  return (
    <div className={`field ${f.kind === "long_text" ? "full" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {f.kind === "choice" ? (
        <select {...common} value={String(value ?? "")} onChange={(e) => change(e.target.value || null)}>
          <option value="">Choose</option>
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
              {c.active ? "" : " (switched off)"}
            </option>
          ))}
        </select>
      ) : f.kind === "long_text" ? (
        <textarea {...common} value={String(value ?? "")} onChange={(e) => change(e.target.value || null)} />
      ) : (
        <input
          {...common}
          type={f.kind === "number" ? "number" : f.kind === "date" ? "date" : "text"}
          step="any"
          value={String(value ?? "")}
          onChange={(e) =>
            change(e.target.value === "" ? null : f.kind === "number" ? Number(e.target.value) : e.target.value)
          }
        />
      )}
      {after}
    </div>
  );
}
