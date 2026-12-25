"use client";
import { useState } from "react";
import { slugOf } from "@alankara/shared/utilities/fields";
import { Moment, Num, Pick, Text, Tick, Words } from "@/components/inputs";
import type { Part } from "./ProductSteps";

export default function WebsiteStep({ draft: d, setup }: Part) {
  const [add, setAdd] = useState(""),
    text = (key: Parameters<typeof d.get>[0]) => ({
      name: key,
      value: String(d.get(key) ?? ""),
      error: d.errors[key],
      change: (v: string) => d.set(key, v),
    }),
    collections = d.list("collection_ids"),
    related = d.list("related_ids"),
    { checkout, checkout_problem } = d.data.review,
    name = d.get("display_name") || d.get("name");
  return (
    <div className="stack">
      <fieldset className="group" data-field="site_mode" tabIndex={-1}>
        <legend>Sell it now?</legend>
        <label className="check">
          <input
            type="radio"
            name="mode"
            checked={d.get("site_mode") === "sell"}
            onChange={() => d.set("site_mode", "sell")}
          />
          <span>Sell it</span>
        </label>
        <label className="check">
          <input
            type="radio"
            name="mode"
            checked={d.get("site_mode") === "coming_soon"}
            onChange={() => d.set("site_mode", "coming_soon")}
          />
          <span>Coming Soon: customers see it and cannot buy it</span>
        </label>
        {!checkout && d.get("site_mode") === "sell" && <p className="error">{checkout_problem}</p>}
        {checkout === "practice" && (
          <p className="soft">
            This is your practice database, so customers pay with the practice checkout. No real money moves.
          </p>
        )}
        <div className="fields">
          <Moment
            label="Show from"
            name="publish_at"
            value={d.get("publish_at")}
            change={(v) => d.set("publish_at", v)}
            error={d.errors.publish_at}
            help="Empty: as soon as you publish."
          />
          <Pick
            {...text("sold_out")}
            label="When it is sold out"
            options={[
              { value: "default", label: "Follow the setting for the shop" },
              { value: "show", label: "Keep showing it, last in the list" },
              { value: "hide", label: "Hide it" },
            ]}
          />
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Name and address on the website</legend>
        <div className="fields">
          <Text
            {...text("display_name")}
            label="Name for customers"
            placeholder={d.get("name")}
            max={200}
            full
            help="Empty: the product name."
          />
          <Text
            {...text("slug")}
            value={d.get("slug") ?? ""}
            label="Web address"
            full
            help={`Your site, then /products/${d.get("slug") ?? ""}. Old addresses keep working.`}
            change={(v) => d.set("slug", v.endsWith("-") ? `${slugOf(v)}-` : slugOf(v))}
          />
          <Text
            {...text("badge")}
            label="Label on the card"
            max={30}
            list={["New", "Handmade", "Festival pick", "Last pieces"]}
          />
          <Num
            label="Place in lists"
            name="web_sort"
            value={d.get("web_sort")}
            change={(v) => d.set("web_sort", v ?? 0)}
            help="Lower comes first."
          />
          <Tick
            label="Show under Chosen by us"
            name="featured"
            value={d.get("featured")}
            change={(v) => d.set("featured", v)}
          />
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Collections</legend>
        <div className="chips">
          {setup.collections
            .filter((c) => c.kind === "manual")
            .map((c) => (
              <label key={c.id} className="chip">
                <input
                  type="checkbox"
                  checked={collections.includes(c.id)}
                  onChange={(e) =>
                    d.set(
                      "collection_ids",
                      e.target.checked ? [...collections, c.id] : collections.filter((x) => x !== c.id),
                    )
                  }
                />
                {c.name}
                {!c.show_on_site && " (hidden)"}
              </label>
            ))}
        </div>
        <p className="soft">Collections with a rule, such as gifts under a price, fill themselves.</p>
      </fieldset>
      <fieldset className="group">
        <legend>Goes well with</legend>
        <ul className="log">
          {related.map((id) => (
            <li key={id} className="row between">
              {setup.products.find((p) => p.id === id)?.name ?? "A product that is gone"}
              <button
                type="button"
                className="link"
                onClick={() =>
                  d.set(
                    "related_ids",
                    related.filter((x) => x !== id),
                  )
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="fields">
          <Pick
            label="Add a product"
            name="related"
            value={add}
            empty="Choose"
            options={setup.products.filter((p) => !related.includes(p.id)).map((p) => ({ value: p.id, label: p.name }))}
            change={(v) => {
              setAdd("");
              if (v) d.set("related_ids", [...related, v]);
            }}
          />
        </div>
        <p className="soft">With none chosen, products of the same category are shown.</p>
      </fieldset>
      <fieldset className="group">
        <legend>Search engines and search words</legend>
        <div className="fields">
          <Text
            {...text("meta_title")}
            label="Title"
            max={70}
            placeholder={name}
            help={`${d.get("meta_title").length} of 70`}
            full
          />
          <Text
            {...text("meta_description")}
            label="Text"
            max={170}
            placeholder={d.get("short_description")}
            help={`${d.get("meta_description").length} of 170`}
            full
          />
          <Words
            label="Search words"
            name="search_keywords"
            value={d.get("search_keywords")}
            change={(v) => d.set("search_keywords", v)}
            help="Other names customers may type, separated by commas."
          />
          <Words label="Tags" name="tags" value={d.get("tags")} change={(v) => d.set("tags", v)} />
        </div>
        <div className="result" aria-label="How a search engine may show it">
          <b>{d.get("meta_title") || name}</b>
          <span className="good">/products/{d.get("slug")}</span>
          <p>{d.get("meta_description") || d.get("short_description") || d.get("description").slice(0, 160)}</p>
        </div>
      </fieldset>
    </div>
  );
}
