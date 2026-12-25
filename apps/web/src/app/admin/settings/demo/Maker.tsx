"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import type { demoAnswers } from "@alankara/shared/dto/demo";
import type { z } from "zod";
import { send } from "@/client/send";
import { useTurns, type Turn } from "@/client/turns";
import Progress from "@/components/Progress";
import { usd } from "@/components/ui";

type Preview = z.output<(typeof demoAnswers)["/demo/preview"]>;
const NUMBERS = [
  ["products", "Products", 60, 0, 60],
  ["max_variants", "Most sizes and colors for each product", 12, 1, 12],
  ["suppliers", "Suppliers", 8, 1, 12],
  ["purchase_orders", "Purchase orders", 15, 0, 30],
  ["quick_purchases", "Quick purchases", 5, 0, 10],
  ["shipments", "Inbound shipments", 8, 0, 20],
  ["receipts", "Deliveries already counted", 6, 0, 20],
  ["bills", "Supplier bills", 12, 0, 30],
  ["disputes", "Disputes", 3, 0, 10],
  ["customers", "Customers", 30, 0, 40],
  ["orders", "Customer orders", 40, 0, 120],
  ["returns", "Returns", 5, 0, 20],
  ["days", "Spread over how many days", 60, 1, 180],
  ["stock_min", "Fewest units in stock", 0, 0, 1000],
  ["stock_max", "Most units in stock", 1000, 0, 1000],
] as const;
export default function Maker({ warehouses, categories }: Pick<Answer<"/demo">, "warehouses" | "categories">) {
  const router = useRouter(),
    form = useRef<HTMLFormElement>(null),
    [seen, setSeen] = useState<Preview | null>(null),
    [busy, setBusy] = useState(false),
    { turn, problem, setProblem, run } = useTurns();
  function options() {
    const f = new FormData(form.current!),
      cents = (k: string) => (f.get(k) ? Math.round(Number(f.get(k)) * 100) : null);
    return {
      ...Object.fromEntries(NUMBERS.map(([k]) => [k, Number(f.get(k))])),
      categories: f.getAll("categories"),
      price_min_minor: cents("price_min"),
      price_max_minor: cents("price_max"),
      warehouse_id: f.get("warehouse_id") || null,
      publication: f.get("publication"),
      images: f.get("images") === "on",
      failed: f.get("failed") === "on",
    };
  }
  async function preview() {
    if (!form.current!.reportValidity()) return;
    setBusy(true);
    setProblem("");
    const r = await send<Preview>("POST", "/demo/preview", options());
    setBusy(false);
    setSeen(r.ok ? r.data : null);
    if (!r.ok) setProblem(r.problems[0]?.message ?? r.message);
  }
  async function generate(e: React.FormEvent) {
    e.preventDefault();
    const id = crypto.randomUUID();
    await run<Turn>(
      { path: "/demo/batches", body: { id, options: options() } },
      `/demo/batches/${id}/continue`,
      (t) => t,
    );
    router.refresh();
  }
  return (
    <form ref={form} className="stack" onSubmit={generate} onChange={() => setSeen(null)}>
      <fieldset className="bare stack" disabled={!!turn}>
        <div className="fields">
          {NUMBERS.map(([k, label, value, min, max]) => (
            <label key={k} className="field">
              {label}
              <input type="number" name={k} defaultValue={value} min={min} max={max} required />
            </label>
          ))}
          <label className="field">
            Lowest price in dollars
            <input type="number" name="price_min" min={0} step="0.01" placeholder="Any" />
          </label>
          <label className="field">
            Highest price in dollars
            <input type="number" name="price_max" min={0.01} step="0.01" placeholder="Any" />
          </label>
          <label className="field">
            Warehouse
            <select name="warehouse_id" defaultValue="">
              <option value="">Main, with two sample warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            On the website
            <select name="publication" defaultValue="mixed">
              <option value="mixed">A mix of every state</option>
              <option value="all">Publish all that can be</option>
              <option value="drafts">Drafts only</option>
            </select>
          </label>
        </div>
        <details>
          <summary>Only some categories</summary>
          <div className="row">
            {categories.map((c) => (
              <label key={c.slug} className="check">
                <input type="checkbox" name="categories" value={c.slug} />
                {c.name}
              </label>
            ))}
          </div>
        </details>
        <label className="check">
          <input type="checkbox" name="images" defaultChecked />
          Draw sample pictures
        </label>
        <label className="check">
          <input type="checkbox" name="failed" defaultChecked />
          Include declined payments
        </label>
        <div className="row">
          <button type="button" className="btn plain" onClick={preview} disabled={busy}>
            {busy ? "Counting" : "Preview demo data"}
          </button>
          <button className="btn">Generate demo data</button>
        </div>
      </fieldset>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {turn && <Progress turn={turn} what="Making sample data" />}
      {seen && !turn && (
        <div className="group" role="status">
          <h3>This would make</h3>
          <dl className="facts">
            {seen.counts.map((c) => (
              <div key={c.label}>
                <dt>{c.label}</dt>
                <dd>{c.count}</dd>
              </div>
            ))}
          </dl>
          {seen.notes.map((n) => (
            <p key={n} className="soft">
              {n}
            </p>
          ))}
          <details>
            <summary>The products ({seen.products.length})</summary>
            <ul>
              {seen.products.map((p) => (
                <li key={p.name}>
                  {p.name}, {p.price_minor ? usd(p.price_minor) : "no price"}, {p.stock} in stock
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </form>
  );
}
