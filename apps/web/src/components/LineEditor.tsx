"use client";
import { useState } from "react";
import { readLines } from "@alankara/shared/utilities/buying";
import { formatMoney } from "@alankara/shared/utilities/money";
import { Num, Text } from "./inputs";
import { line, type Line } from "./lines";

export type Known = { id: string; label: string };
/** Products on an order or a bill. A name from the catalog is recognised as you type; other names can become new products. */
export default function LineEditor({
  lines,
  change,
  known,
  currency,
  errors,
  allowNew,
  costOf,
}: {
  lines: Line[];
  change: (lines: Line[]) => void;
  known: Known[];
  currency: string;
  errors: Record<string, string>;
  allowNew?: boolean;
  /** The price agreed with this supplier, filled in while the field is empty. */
  costOf?: (variantId: string) => number | undefined;
}) {
  const [pasting, setPasting] = useState(false),
    [text, setText] = useState(""),
    [unread, setUnread] = useState<string[]>([]);
  const match = (name: string) => known.find((k) => k.label.toLowerCase() === name.trim().toLowerCase());
  const put = (key: string, patch: Partial<Line>) => change(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const named = (l: Line, name: string) => {
    const k = match(name);
    put(l.key, {
      name,
      variant_id: k?.id ?? null,
      ...(k && l.unit_cost_minor === null && { unit_cost_minor: costOf?.(k.id) ?? null }),
    });
  };
  return (
    <div className="stack">
      <div className="lines">
        {lines.map((l, i) => (
          <div key={l.key} className="line goods" role="group" aria-label={`Product ${i + 1}`}>
            <Text
              name={`lines.${i}.name`}
              label="Product"
              full
              value={l.name}
              change={(v) => named(l, v)}
              list={known.map((k) => k.label)}
              max={200}
              error={errors[`lines.${i}.name`] ?? errors[`lines.${i}.variant_id`]}
              help={
                !l.name
                  ? allowNew
                    ? "Choose one you know, or write a new name."
                    : "Start typing to find it."
                  : l.variant_id
                    ? "In your catalog."
                    : allowNew
                      ? "New. It becomes a draft product."
                      : undefined
              }
            />
            <Num
              name={`lines.${i}.quantity`}
              label="Quantity"
              value={l.quantity}
              min={1}
              change={(v) => put(l.key, { quantity: v })}
              error={errors[`lines.${i}.quantity`]}
            />
            <Num
              name={`lines.${i}.unit_cost_minor`}
              label={`Price for one, ${currency}`}
              money
              min={1}
              value={l.unit_cost_minor}
              change={(v) => put(l.key, { unit_cost_minor: v })}
              error={errors[`lines.${i}.unit_cost_minor`]}
            />
            <div className="field">
              <span>Amount</span>
              <span className="num">{formatMoney((l.quantity ?? 0) * (l.unit_cost_minor ?? 0), currency)}</span>
            </div>
            <button
              type="button"
              className="link"
              onClick={() => change(lines.filter((x) => x.key !== l.key))}
              disabled={lines.length === 1}
            >
              Remove<span className="unseen"> {l.name || `product ${i + 1}`}</span>
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button type="button" className="btn plain" onClick={() => change([...lines, line()])}>
          Add another product
        </button>
        <button type="button" className="btn plain" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>
          Paste from a list
        </button>
      </div>
      {pasting && (
        <div className="box stack">
          <Text
            name="paste"
            label="One product on each line: name, quantity, price for one"
            long
            value={text}
            change={setText}
            placeholder="Pearl necklace, 10, 1200"
          />
          <div>
            <button
              type="button"
              className="btn"
              disabled={!text.trim()}
              onClick={() => {
                const r = readLines(text),
                  fresh = r.lines.map((x) => line({ ...x, variant_id: match(x.name)?.id ?? null }));
                change([...lines.filter((l) => l.name || l.quantity || l.unit_cost_minor), ...fresh]);
                setUnread(r.unread);
                setText(r.unread.join("\n"));
                if (!r.unread.length) setPasting(false);
              }}
            >
              Add these
            </button>
          </div>
          {unread.length > 0 && (
            <p className="error" role="alert">
              {unread.length === 1 ? "1 line was" : `${unread.length} lines were`} not understood and{" "}
              {unread.length === 1 ? "is" : "are"} still in the box. Write a name, a quantity and a price.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
type Found = { step: string; field: string; label: string; message: string };
export const lineProblems = (step: string, lines: Line[], allowNew = false): Found[] =>
  lines.flatMap((l, i) => {
    const label = l.name || `Product ${i + 1}`,
      p = (field: string, message: string) => ({ step, field: `lines.${i}.${field}`, label, message });
    return [
      ...(l.name.trim() && (allowNew || l.variant_id)
        ? []
        : [
            p(
              "name",
              l.name.trim()
                ? "Not in your catalog. Choose one from the list, or add the product first."
                : "Choose a product.",
            ),
          ]),
      ...(l.quantity ? [] : [p("quantity", "Enter how many.")]),
      ...(l.unit_cost_minor ? [] : [p("unit_cost_minor", "Enter the price for one.")]),
    ];
  });
export const lineFacts = (lines: Line[], currency: string): [string, string][] =>
  lines
    .filter((l) => l.name)
    .map((l) => [l.name, `${l.quantity ?? 0} at ${formatMoney(l.unit_cost_minor ?? 0, currency)}`]);
