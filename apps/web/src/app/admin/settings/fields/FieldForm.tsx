"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FieldRow } from "@alankara/shared/dto/catalog";
import type { Entity } from "@alankara/shared/utilities/layouts";
import { send } from "@/client/send";
import { Answer } from "@/components/DetailsForm";
import { Pick, Text, Tick } from "@/components/inputs";
import { KIND_WORDS } from "./kinds";

type Category = { id: string; parent_id: string | null; name: string };
const EMPTY: FieldRow = {
  id: "",
  entity: "product",
  key: "",
  label: "",
  help: "",
  kind: "choice",
  unit: "",
  required: false,
  default_value: null,
  makes_variants: false,
  all_categories: true,
  show_if: {},
  show_as_filter: false,
  show_on_site: true,
  show_in_list: false,
  section: "Details",
  sort: 0,
  active: true,
  choices: [],
  categories: [],
};
export default function FieldForm({
  entity,
  first,
  others,
  categories,
}: {
  entity: Entity;
  first?: FieldRow;
  others: FieldRow[];
  categories: Category[];
}) {
  const router = useRouter(),
    [f, setF] = useState<FieldRow>(first ?? { ...EMPTY, entity }),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null),
    [busy, setBusy] = useState(false);
  const set = (v: Partial<FieldRow>) => {
      setF((x) => ({ ...x, ...v }));
      setMessage(null);
    },
    product = entity === "product",
    askers = others.filter((o) => o.id !== f.id && ["choice", "multi_choice", "yes_no"].includes(o.kind)),
    asker = askers.find((o) => o.key === f.show_if.field),
    filterable = ["choice", "multi_choice", "yes_no"].includes(f.kind);
  async function save() {
    setBusy(true);
    const { id: _id, choices: _choices, sort: _sort, ...body } = f;
    void _id;
    void _choices;
    void _sort;
    const r = await send<{ id: string }>(
      first ? "PUT" : "POST",
      first ? `/config/fields/${first.id}` : "/config/fields",
      {
        ...body,
        show_as_filter: product && filterable && f.show_as_filter,
        makes_variants: product && f.kind === "choice" && f.makes_variants,
        all_categories: !product || f.all_categories,
        categories: product && !f.all_categories ? f.categories : [],
      },
    );
    setBusy(false);
    setErrors(Object.fromEntries(r.problems.map((p) => [p.path, p.message])));
    setMessage({ ok: r.ok, text: r.ok ? "Saved. The forms show it now." : r.message });
    if (r.ok && !first) router.push(`/admin/settings/fields/${r.data.id}?for=${entity}`);
    else if (r.ok) router.refresh();
  }
  const main = categories.filter((c) => !c.parent_id),
    link = (id: string) => f.categories.find((c) => c.category_id === id),
    asks = (id: string, on: boolean) =>
      set({
        categories: on
          ? [...f.categories, { category_id: id, required: false }]
          : f.categories.filter((c) => c.category_id !== id),
      });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset className="group">
        <legend>The question</legend>
        <div className="fields">
          <Text
            label="Name"
            name="label"
            required
            max={80}
            value={f.label}
            error={errors.label}
            change={(v) => set({ label: v })}
          />
          <Pick
            label="Kind of answer"
            name="kind"
            value={f.kind}
            options={Object.entries(KIND_WORDS).map(([value, label]) => ({ value, label }))}
            change={(v) => set({ kind: v as FieldRow["kind"], default_value: null })}
          />
          {f.kind === "number" && (
            <Text label="Unit" name="unit" max={20} value={f.unit} change={(v) => set({ unit: v })} placeholder="cm" />
          )}
          <Text
            label="Help under the field"
            name="help"
            max={300}
            full
            value={f.help}
            change={(v) => set({ help: v })}
          />
          <Text
            label="Section of the form"
            name="section"
            max={60}
            value={f.section}
            error={errors.section}
            list={[...new Set(others.map((o) => o.section))]}
            change={(v) => set({ section: v })}
          />
          <Tick
            label="Mandatory"
            name="required"
            value={f.required}
            change={(v) => set({ required: v })}
            help={product ? "A draft can still be saved without it. Publishing needs it." : undefined}
          />
          {(first || !["choice", "multi_choice"].includes(f.kind)) && (
            <Answer
              field={{ ...f, label: "Filled in for new records", help: "", required: false }}
              value={f.default_value ?? undefined}
              error={errors.default_value}
              change={(v) => set({ default_value: v })}
            />
          )}
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>When it is asked</legend>
        <div className="fields">
          <Pick
            label="Only when another field has a certain answer"
            name="show_if"
            value={f.show_if.field ?? ""}
            empty="Always ask"
            options={askers.map((o) => ({ value: o.key, label: o.label }))}
            change={(v) => set({ show_if: v ? { field: v, in: [] } : {} })}
          />
        </div>
        {asker && (
          <div className="chips" role="group" aria-label={`Answers of ${asker.label}`}>
            {(asker.kind === "yes_no"
              ? [
                  { value: "true", label: "Yes" },
                  { value: "false", label: "No" },
                ]
              : asker.choices
            ).map((c) => (
              <label key={c.value} className="chip">
                <input
                  type="checkbox"
                  checked={f.show_if.in?.includes(c.value) ?? false}
                  onChange={(e) =>
                    set({
                      show_if: {
                        field: asker.key,
                        in: e.target.checked
                          ? [...(f.show_if.in ?? []), c.value]
                          : f.show_if.in?.filter((x) => x !== c.value),
                      },
                    })
                  }
                />
                {c.label}
              </label>
            ))}
          </div>
        )}
        {product && (
          <>
            <Tick
              label="Ask it for every category"
              name="all_categories"
              value={f.all_categories}
              change={(v) => set({ all_categories: v })}
            />
            {!f.all_categories && (
              <div className="tree">
                {main.map((m) => (
                  <fieldset key={m.id} className="group">
                    <legend>{m.name}</legend>
                    {[{ ...m, name: `All of ${m.name}` }, ...categories.filter((c) => c.parent_id === m.id)].map(
                      (c) => (
                        <div key={c.id} className="row between">
                          <label className="check">
                            <input
                              type="checkbox"
                              checked={Boolean(link(c.id))}
                              onChange={(e) => asks(c.id, e.target.checked)}
                            />
                            <span>{c.name}</span>
                          </label>
                          {link(c.id) && (
                            <label className="check">
                              <input
                                type="checkbox"
                                checked={link(c.id)!.required}
                                onChange={(e) =>
                                  set({
                                    categories: f.categories.map((x) =>
                                      x.category_id === c.id ? { ...x, required: e.target.checked } : x,
                                    ),
                                  })
                                }
                              />
                              <span>
                                Mandatory<span className="unseen"> for {c.name}</span>
                              </span>
                            </label>
                          )}
                        </div>
                      ),
                    )}
                  </fieldset>
                ))}
              </div>
            )}
          </>
        )}
      </fieldset>
      <fieldset className="group">
        <legend>Where it is used</legend>
        <div className="fields">
          {product && (
            <>
              <Tick
                label="Show it on the product page of the website"
                name="show_on_site"
                value={f.show_on_site}
                change={(v) => set({ show_on_site: v })}
              />
              {filterable && (
                <Tick
                  label="Customers can filter by it"
                  name="show_as_filter"
                  value={f.show_as_filter}
                  change={(v) => set({ show_as_filter: v })}
                />
              )}
              {f.kind === "choice" && (
                <Tick
                  label="Each choice is sold as its own option"
                  name="makes_variants"
                  value={f.makes_variants}
                  change={(v) => set({ makes_variants: v })}
                  help="Like color and size: own SKU, price and stock."
                />
              )}
            </>
          )}
          <Tick
            label="Use this field"
            name="active"
            value={f.active}
            change={(v) => set({ active: v })}
            help="Off: no longer asked. Answers already given stay."
          />
        </div>
      </fieldset>
      {message && (
        <p className={message.ok ? "good" : "error"} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
      <div>
        <button className="btn" disabled={busy}>
          {busy
            ? "Saving"
            : first
              ? "Save field"
              : ["choice", "multi_choice"].includes(f.kind)
                ? "Save and add the choices"
                : "Add field"}
        </button>
      </div>
    </form>
  );
}
