"use client";
import { useState } from "react";
import { combinations } from "@alankara/shared/utilities/fields";
import { send } from "@/client/send";
import { useConfirm } from "@/components/ConfirmDialog";
import { Num, Text, Tick } from "@/components/inputs";
import type { Part } from "./ProductSteps";

const key = (o: Record<string, string>) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
export default function OptionsStep({ draft, fields }: Part) {
  const { data, id, reload } = draft,
    makers = fields.filter((f) => f.makes_variants && f.active),
    have = new Set(data.variants.filter((v) => v.active).map((v) => key(v.attributes as Record<string, string>)));
  const [picked, setPicked] = useState<Record<string, string[]>>(() =>
      Object.fromEntries(
        makers.map((f) => [
          f.key,
          [...new Set(data.variants.flatMap((v) => (v.attributes as Record<string, string>)[f.key] ?? []))],
        ]),
      ),
    ),
    [off, setOff] = useState<string[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [ask, dialog] = useConfirm();
  const possible = combinations(Object.fromEntries(makers.map((f) => [f.key, picked[f.key] ?? []]))).filter(
      (c) => !have.has(key(c)),
    ),
    chosen = possible.filter((c) => !off.includes(key(c))),
    named = (c: Record<string, string>) =>
      makers
        .flatMap((f) => (c[f.key] ? (f.choices.find((x) => x.value === c[f.key])?.label ?? c[f.key]!) : []))
        .join(" / ");
  async function run(work: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(true);
    setError("");
    await draft.save();
    const r = await work();
    if (!r.ok) setError(r.message);
    await reload();
    setBusy(false);
  }
  const make = (list: Record<string, string>[]) =>
    run(() => send("POST", `/products/${id}/variants/generate`, { combinations: list }));
  return (
    <div className="stack" data-field="variants" tabIndex={-1}>
      {makers.map((f) => (
        <fieldset key={f.id} className="group">
          <legend>{f.label}</legend>
          <div className="chips">
            {f.choices
              .filter((c) => c.active || picked[f.key]?.includes(c.value))
              .map((c) => (
                <label key={c.value} className="chip">
                  <input
                    type="checkbox"
                    checked={picked[f.key]?.includes(c.value) ?? false}
                    onChange={(e) =>
                      setPicked((p) => ({
                        ...p,
                        [f.key]: e.target.checked
                          ? [...(p[f.key] ?? []), c.value]
                          : (p[f.key] ?? []).filter((x) => x !== c.value),
                      }))
                    }
                  />
                  {c.swatch && <i style={{ background: c.swatch }} />}
                  {c.label}
                </label>
              ))}
          </div>
        </fieldset>
      ))}
      {!makers.length && <p>This category has no options such as color or size. Add the product as one item.</p>}
      {possible.length > 0 && (
        <fieldset className="group">
          <legend>Tick the ones you really have</legend>
          <div className="chips">
            {possible.map((c) => (
              <label key={key(c)} className="chip">
                <input
                  type="checkbox"
                  checked={!off.includes(key(c))}
                  onChange={(e) => setOff((o) => (e.target.checked ? o.filter((x) => x !== key(c)) : [...o, key(c)]))}
                />
                {named(c)}
              </label>
            ))}
          </div>
          <div>
            <button type="button" className="btn" disabled={busy || !chosen.length} onClick={() => void make(chosen)}>
              Add {chosen.length === 1 ? "1 option" : `${chosen.length} options`}
            </button>
          </div>
        </fieldset>
      )}
      {!data.variants.length && (
        <div>
          <button
            type="button"
            className={`btn ${possible.length ? "plain" : ""}`}
            disabled={busy}
            onClick={() => void make([{}])}
          >
            There is only one kind
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data.variants.map((v) => (
        <fieldset key={v.id} className={`group ${draft.variant(v, "active") ? "" : "faded"}`}>
          <legend>{v.title === "Default" ? "The product" : v.title}</legend>
          <div className="fields">
            <Text
              label="SKU"
              name={`variant.${v.id}.sku`}
              value={draft.variant(v, "sku")}
              error={draft.errors[`variant.${v.id}.sku`]}
              change={(x) => draft.set(`variant.${v.id}.sku`, x)}
            />
            <Text
              label="Barcode"
              name={`variant.${v.id}.barcode`}
              value={draft.variant(v, "barcode") ?? ""}
              error={draft.errors[`variant.${v.id}.barcode`]}
              change={(x) => draft.set(`variant.${v.id}.barcode`, x)}
            />
            <Num
              label="Weight in grams"
              name={`weight.${v.id}`}
              value={draft.variant(v, "weight_g") || null}
              error={draft.errors[`variant.${v.id}.weight_g`]}
              change={(x) => draft.set(`variant.${v.id}.weight_g`, x ?? 0)}
            />
            <Tick
              label="I sell this one"
              name={`variant.${v.id}.active`}
              value={draft.variant(v, "active")}
              change={(x) => draft.set(`variant.${v.id}.active`, x)}
            />
          </div>
          {v.removable && data.variants.length > 1 && (
            <div>
              <button
                type="button"
                className="link error"
                onClick={async () => {
                  if (
                    await ask({ title: `Remove ${v.title}?`, action: "Remove option", keep: "Keep it", danger: true })
                  )
                    void run(() => send("DELETE", `/products/${id}/variants/${v.id}`));
                }}
              >
                Remove {v.title}
              </button>
            </div>
          )}
        </fieldset>
      ))}
      {dialog}
    </div>
  );
}
