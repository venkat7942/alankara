"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { slugOf } from "@alankara/shared/utilities/fields";
import { send } from "@/client/send";
import Picture, { type Pictures } from "@/components/Picture";
import { Moment, Num, Pick, Text, Tick } from "@/components/inputs";

type Rule = { newer_than_days?: number; max_price_minor?: number; min_price_minor?: number; on_sale?: boolean };
export type Collection = {
  name: string;
  slug: string;
  image_path: string;
  description: string;
  kind: "manual" | "rule";
  rule: Rule;
  visible_from: string | null;
  visible_to: string | null;
  show_on_site: boolean;
  featured: boolean;
  product_ids: string[];
};
export default function CollectionForm({
  id,
  first,
  products,
  pictures,
  owner,
}: {
  id?: string;
  first: Collection;
  products: { id: string; name: string }[];
  pictures: Pictures;
  owner: string;
}) {
  const router = useRouter(),
    [c, setC] = useState(first),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null),
    [busy, setBusy] = useState(false);
  const set = (v: Partial<Collection>) => {
      setC((x) => ({ ...x, ...v }));
      setMessage(null);
    },
    rule = (v: Rule) => set({ rule: Object.fromEntries(Object.entries({ ...c.rule, ...v }).filter(([, x]) => x)) }),
    move = (i: number, by: number) => {
      const next = [...c.product_ids];
      next.splice(i + by, 0, next.splice(i, 1)[0]!);
      set({ product_ids: next });
    };
  async function save() {
    setBusy(true);
    const r = await send<{ id: string }>(id ? "PUT" : "POST", id ? `/collections/${id}` : "/collections", {
      ...c,
      product_ids: c.kind === "manual" ? c.product_ids : [],
    });
    setBusy(false);
    setErrors(Object.fromEntries(r.problems.map((p) => [p.path, p.message])));
    setMessage({ ok: r.ok, text: r.ok ? "Saved. The website shows it now." : r.message });
    if (r.ok && !id) router.push(`/admin/collections/${r.data.id}`);
    else if (r.ok) router.refresh();
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="fields">
        <Text label="Name" name="name" required value={c.name} error={errors.name} change={(v) => set({ name: v })} />
        <Text
          label="Web address"
          name="slug"
          value={c.slug}
          error={errors.slug}
          help="Empty: made from the name."
          change={(v) => set({ slug: v.endsWith("-") ? `${slugOf(v)}-` : slugOf(v) })}
        />
        <Text
          label="Text on its page"
          name="description"
          long
          value={c.description}
          change={(v) => set({ description: v })}
        />
        <Moment
          label="Show from"
          name="visible_from"
          value={c.visible_from}
          change={(v) => set({ visible_from: v })}
          help="Empty: at once."
        />
        <Moment
          label="Show until"
          name="visible_to"
          value={c.visible_to}
          change={(v) => set({ visible_to: v })}
          help="Empty: no end."
        />
        <Tick
          label="Show on the website"
          name="show_on_site"
          value={c.show_on_site}
          change={(v) => set({ show_on_site: v })}
        />
        <Tick label="Show on the home page" name="featured" value={c.featured} change={(v) => set({ featured: v })} />
      </div>
      <Picture
        value={c.image_path}
        change={(v) => set({ image_path: v })}
        pictures={pictures}
        owner={owner}
        error={errors.image_path}
      />
      <fieldset className="group">
        <legend>What is in it?</legend>
        <label className="check">
          <input type="radio" name="kind" checked={c.kind === "manual"} onChange={() => set({ kind: "manual" })} />
          <span>Products I choose</span>
        </label>
        <label className="check">
          <input type="radio" name="kind" checked={c.kind === "rule"} onChange={() => set({ kind: "rule" })} />
          <span>Every product that fits a rule</span>
        </label>
        {c.kind === "rule" ? (
          <div className="fields">
            <Num
              label="Published in the last days"
              name="newer"
              value={c.rule.newer_than_days ?? null}
              change={(v) => rule({ newer_than_days: v ?? 0 })}
            />
            <Num
              money
              label="Price from"
              name="min"
              value={c.rule.min_price_minor ?? null}
              change={(v) => rule({ min_price_minor: v ?? 0 })}
            />
            <Num
              money
              label="Price up to"
              name="max"
              value={c.rule.max_price_minor ?? null}
              change={(v) => rule({ max_price_minor: v ?? 0 })}
            />
            <Tick label="On sale" name="on_sale" value={c.rule.on_sale ?? false} change={(v) => rule({ on_sale: v })} />
          </div>
        ) : (
          <>
            <ol className="arrange">
              {c.product_ids.map((p, i) => {
                const name = products.find((x) => x.id === p)?.name ?? "An archived product";
                return (
                  <li key={p}>
                    <span>{name}</span>
                    <div className="row">
                      <button type="button" className="link" disabled={!i} onClick={() => move(i, -1)}>
                        Move up<span className="unseen"> {name}</span>
                      </button>
                      <button
                        type="button"
                        className="link"
                        disabled={i === c.product_ids.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        Move down<span className="unseen"> {name}</span>
                      </button>
                      <button
                        type="button"
                        className="link error"
                        onClick={() => set({ product_ids: c.product_ids.filter((x) => x !== p) })}
                      >
                        Remove<span className="unseen"> {name}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="fields">
              <Pick
                label="Add a product"
                name="add"
                value=""
                empty="Choose"
                options={products
                  .filter((p) => !c.product_ids.includes(p.id))
                  .map((p) => ({ value: p.id, label: p.name }))}
                change={(v) => v && set({ product_ids: [...c.product_ids, v] })}
              />
            </div>
          </>
        )}
        {errors.rule && <p className="error">{errors.rule}</p>}
      </fieldset>
      {message && (
        <p className={message.ok ? "good" : "error"} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
      <div>
        <button className="btn" disabled={busy}>
          {busy ? "Saving" : "Save collection"}
        </button>
      </div>
    </form>
  );
}
