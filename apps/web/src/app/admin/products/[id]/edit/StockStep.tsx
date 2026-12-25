"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { send } from "@/client/send";
import { Num, Pick } from "@/components/inputs";
import type { Part } from "./ProductSteps";

export default function StockStep({ draft, setup }: Part) {
  const rows = draft.data.variants.filter((v) => v.active),
    [bin, setBin] = useState(setup.bins.length === 1 ? setup.bins[0]!.id : ""),
    [books, setBooks] = useState(""),
    [count, setCount] = useState<Record<string, number | null>>({}),
    [cost, setCost] = useState<Record<string, number | null>>({}),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null),
    [busy, setBusy] = useState(false),
    key = useRef("");
  async function add() {
    const lines = rows
      .filter((v) => count[v.id])
      .map((v) => ({ v, quantity: count[v.id]!, unit_cost_minor: cost[v.id] ?? null }));
    const bad = !lines.length
      ? "Enter how many you have of at least one."
      : !bin
        ? "Choose where they are."
        : !books
          ? "Say whether Druthion Books already counts them."
          : lines.some((l) => l.unit_cost_minor === null)
            ? "Enter what each one cost you. Zero is allowed for a gift."
            : "";
    if (bad) return setMessage({ ok: false, text: bad });
    setBusy(true);
    // The same key until it succeeds, so a second press never counts the goods twice.
    const r = await send("POST", `/products/${draft.id}/opening-stock`, {
      idempotency_key: (key.current ||= crypto.randomUUID()),
      bin_id: bin,
      in_books: books === "yes",
      lines: lines.map(({ v, ...l }) => ({ variant_id: v.id, ...l })),
    });
    if (r.ok) {
      key.current = "";
      setCount({});
      setCost({});
      await draft.reload();
    }
    setBusy(false);
    setMessage({ ok: r.ok, text: r.ok ? "Stock added." : r.message });
  }
  return (
    <div className="stack" data-field="stock" tabIndex={-1}>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Option</th>
              <th className="r">On the shelf</th>
              <th className="r">Held for orders</th>
              <th className="r">For sale</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id}>
                <td>
                  {v.title === "Default" ? v.sku : v.title}
                  <br />
                  <span className="soft">{v.title === "Default" ? "" : v.sku}</span>
                </td>
                <td className="r">{v.on_hand}</td>
                <td className="r">{v.reserved}</td>
                <td className="r">
                  {v.free}{" "}
                  {v.free <= 0 ? (
                    <span className="pill stop">Sold out</span>
                  ) : (
                    v.free <= setup.lowStockAt && <span className="pill wait">Low</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <fieldset className="group">
        <legend>Units you keep back</legend>
        <p className="soft">These are never sold on your website.</p>
        <div className="fields">
          {rows.map((v) => (
            <Num
              key={v.id}
              label={v.title === "Default" ? "Keep back" : v.title}
              name={`variant.${v.id}.safety_stock`}
              value={draft.variant(v, "safety_stock")}
              change={(x) => draft.set(`variant.${v.id}.safety_stock`, x ?? 0)}
            />
          ))}
          {rows.map((v) => (
            <Num
              key={v.id}
              label={v.title === "Default" ? "Remind me to reorder at" : `Reorder ${v.title} at`}
              name={`variant.${v.id}.reorder_level`}
              value={draft.variant(v, "reorder_level")}
              change={(x) => draft.set(`variant.${v.id}.reorder_level`, x ?? 0)}
            />
          ))}
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Add stock you already have</legend>
        <p className="soft">
          Goods from a purchase come in through <Link href="/admin/purchase-orders">receiving</Link>, with their real
          cost. Use this only for goods you had before.
        </p>
        {rows.map((v) => (
          <div key={v.id} className="fields">
            <Num
              label={`${v.title === "Default" ? "Units" : v.title} you have`}
              name={`count.${v.id}`}
              value={count[v.id] ?? null}
              change={(x) => setCount((c) => ({ ...c, [v.id]: x }))}
            />
            <Num
              money
              label="Cost of one in dollars"
              name={`cost.${v.id}`}
              value={cost[v.id] ?? null}
              change={(x) => setCost((c) => ({ ...c, [v.id]: x }))}
            />
          </div>
        ))}
        <div className="fields">
          <Pick
            label="Where they are"
            name="bin"
            value={bin}
            change={setBin}
            empty="Choose a bin"
            options={setup.bins.map((b) => ({ value: b.id, label: b.label }))}
          />
          <Pick
            label="Does Druthion Books already count them?"
            name="books"
            value={books}
            change={setBooks}
            empty="Choose"
            options={[
              { value: "yes", label: "Yes, send nothing" },
              { value: "no", label: "No, send their value" },
            ]}
          />
        </div>
        {!setup.bins.length && (
          <p className="error">
            You have no bin yet. <Link href="/admin/settings/warehouses">Add a warehouse</Link>
          </p>
        )}
        {message && (
          <p className={message.ok ? "good" : "error"} role={message.ok ? "status" : "alert"}>
            {message.text}
          </p>
        )}
        <div>
          <button type="button" className="btn plain" disabled={busy} onClick={() => void add()}>
            {busy ? "Adding" : "Add stock"}
          </button>
        </div>
      </fieldset>
    </div>
  );
}
