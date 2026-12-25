"use client";
import Link from "next/link";
import { useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Text } from "@/components/inputs";
import type { Category, Part } from "./ProductSteps";

export default function CategoryStep({ draft, setup, open }: Part) {
  const chosen = draft.get("category_id"),
    [find, setFind] = useState(""),
    [ask, dialog] = useConfirm(),
    word = find.trim().toLowerCase(),
    fits = (c: Category) => !word || `${c.name} ${c.name_local}`.toLowerCase().includes(word),
    children = (id: string | null) =>
      setup.categories.filter((c) => c.parent_id === id && (c.active || c.id === chosen)),
    groups = children(null).map((main) => ({
      main,
      subs: children(main.id).filter((c) => fits(main) || fits(c)),
    }));
  async function choose(c: Category) {
    if (c.id === chosen) return;
    const lost = draft.data.product.category_id
      ? setup.fields.filter((f) => {
          const line = [c.id, c.parent_id];
          return (
            draft.values[f.key] !== undefined &&
            !f.all_categories &&
            !f.categories.some((x) => line.includes(x.category_id))
          );
        })
      : [];
    if (
      lost.length &&
      !(await ask({
        title: `Move this product to ${c.name}?`,
        text: `${c.name} does not ask for ${lost.map((f) => f.label).join(", ")}. Those answers are kept and shown under Details, where you can remove them.`,
        action: "Change category",
        keep: "Keep the category",
      }))
    )
      return;
    draft.set("category_id", c.id);
  }
  return (
    <div className="stack">
      <p className="soft">The category decides which details and options the next steps ask for.</p>
      <Text label="Find a category" name="find" value={find} change={setFind} type="search" />
      <div className="tree" data-field="category_id" role="radiogroup" aria-label="Category" tabIndex={-1}>
        {groups
          .filter((g) => g.subs.length || fits(g.main))
          .map(({ main, subs }) => (
            <fieldset key={main.id} className="group">
              <legend>
                {main.name} <span className="soft">{main.name_local}</span>
              </legend>
              {(subs.length ? subs : [main]).map((c) => (
                <label key={c.id} className="check">
                  <input type="radio" name="category" checked={c.id === chosen} onChange={() => void choose(c)} />
                  <span>
                    {c.name} <span className="soft">{c.name_local}</span>
                    {!c.active && " (switched off)"}
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
      </div>
      {word && !groups.some((g) => g.subs.length) && (
        <p>
          No category is called that. <Link href="/admin/categories">Add a category</Link>, or{" "}
          <button type="button" className="link" onClick={() => setFind("")}>
            show all
          </button>
          .
        </p>
      )}
      {chosen && (
        <p>
          <button type="button" className="link" onClick={() => open("details")}>
            Continue with the details
          </button>
        </p>
      )}
      {dialog}
    </div>
  );
}
