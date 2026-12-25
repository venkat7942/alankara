"use client";
import { showValue } from "@alankara/shared/utilities/fields";
import { formatMoney } from "@alankara/shared/utilities/money";
import type { ReactNode } from "react";
import type { Part } from "./ProductSteps";

const usd = (n: number | null) => (n === null ? "No price" : formatMoney(n, "USD"));
export default function ReviewStep({ draft: d, setup, fields, open }: Part) {
  const { data } = d,
    p = data.product,
    rows = data.variants.filter((v) => v.active),
    failed = data.review.checks.filter((c) => !c.ok),
    names = (ids: string[], from: { id: string; name: string }[]) =>
      ids.flatMap((id) => from.find((x) => x.id === id)?.name ?? []).join(", ");
  const parts: [step: string, title: string, facts: [string, ReactNode][]][] = [
    ["category", "Category", [["Category", data.crumbs.map((c) => c.name).join(" / ")]]],
    [
      "details",
      "Details",
      [
        ["Name", p.name],
        ["Short description", p.short_description],
        ["Description", p.description.length > 200 ? `${p.description.slice(0, 200)}…` : p.description],
        ...fields
          .filter((f) => d.values[f.key] !== undefined)
          .map((f): [string, string] => [f.label, showValue(f, d.values[f.key])]),
        [
          "Import check",
          { pending: "Not checked yet", cleared: "Checked, may be sold", blocked: "Not allowed" }[p.compliance_status],
        ],
      ],
    ],
    [
      "photos",
      "Photos",
      [
        [
          `${data.photos.length} ${data.photos.length === 1 ? "photo" : "photos"}`,
          <span key="p" className="row">
            {data.photos
              .slice(0, 6)
              .map((x) => x.url && <img key={x.document_id} className="thumb" src={x.url} alt={x.alt || x.filename} />)}
          </span>,
        ],
      ],
    ],
    [
      "options",
      "Options",
      rows.map((v) => [v.title === "Default" ? "One kind" : v.title, `${v.sku}, ${v.weight_g} g`]),
    ],
    [
      "price",
      "Cost and price",
      rows.map((v) => [
        v.title === "Default" ? v.sku : v.title,
        v.sale_price_minor ? `${usd(v.sale_price_minor)} on sale, was ${usd(v.price_minor)}` : usd(v.price_minor),
      ]),
    ],
    [
      "stock",
      "Stock",
      rows.map((v) => [v.title === "Default" ? v.sku : v.title, `${v.free} for sale, ${v.on_hand} on the shelf`]),
    ],
    [
      "website",
      "Website",
      [
        ["Customers can", p.site_mode === "sell" ? "See and buy it" : "See it, Coming Soon"],
        ["Address", `/products/${p.slug}`],
        ["Collections", names(data.collection_ids, setup.collections)],
        ["Goes well with", names(data.related_ids, setup.products)],
      ],
    ],
  ];
  return (
    <div className="stack wide">
      <section className="stack tight" aria-label="Checklist">
        {failed.length === 0 && <p className="good">Everything on the checklist is in order.</p>}
        <ul className="checks">
          {failed.map((c) => (
            <li key={c.key} className={c.severity}>
              <div>
                <b>{c.label}</b>{" "}
                <span className="pill">
                  {{ blocker: "Needed", warning: "Worth a look", info: "Optional" }[c.severity]}
                </span>
                <br />
                {c.message}
              </div>
              <button type="button" className="btn plain" onClick={() => open(c.step, c.field)}>
                {c.severity === "blocker" ? "Fix now" : "Change"}
                <span className="unseen"> {c.label}</span>
              </button>
            </li>
          ))}
        </ul>
        {data.live && (
          <p>
            Customers see version {data.live.version}.{" "}
            {data.changed ? (
              <>
                Changed since then: <b>{data.changes.map((c) => c.label).join(", ")}</b>.
              </>
            ) : (
              "Nothing has changed since then."
            )}
          </p>
        )}
      </section>
      {parts.map(([step, title, facts]) => {
        const state = data.review.steps.find((s) => s.key === step)!.state;
        return (
          <section key={step} className="group">
            <div className="row between">
              <h3>
                {title}{" "}
                <span className={`pill ${state === "completed" ? "done" : state === "optional" ? "" : "wait"}`}>
                  {state === "completed" ? "Completed" : state === "optional" ? "Optional" : "Not finished"}
                </span>
              </h3>
              <button type="button" className="btn plain" onClick={() => open(step)}>
                Edit<span className="unseen"> {title}</span>
              </button>
            </div>
            <dl className="facts">
              {facts
                .filter(([, v]) => v)
                .map(([k, v], i) => (
                  <div key={i}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            {!facts.some(([, v]) => v) && <p className="soft">Nothing yet.</p>}
          </section>
        );
      })}
    </div>
  );
}
