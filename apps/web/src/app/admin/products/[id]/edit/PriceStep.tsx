"use client";
import { useState } from "react";
import { formatMoney } from "@alankara/shared/utilities/money";
import { Moment, Num, Text } from "@/components/inputs";
import type { Part } from "./ProductSteps";

const usd = (n: number) => formatMoney(n, "USD");
export default function PriceStep({ draft, setup }: Part) {
  const [reason, setReason] = useState(""),
    rows = draft.data.variants.filter((v) => v.active),
    set = (id: string, k: string, v: unknown) => {
      draft.set(`variant.${id}.${k}`, v);
      if (reason) draft.set(`variant.${id}.price_reason`, reason);
    },
    first = rows[0],
    same = first && draft.variant(first, "price_minor"),
    low = rows.filter((v) => {
      const min = draft.variant(v, "min_price_minor"),
        p = draft.variant(v, "price_minor"),
        s = draft.variant(v, "sale_price_minor");
      return min && ((p && p < min) || (s && s < min));
    });
  if (!setup.sells) return <p>Prices are set by someone with the sales role.</p>;
  return (
    <div className="stack">
      <p className="soft">
        Only you see costs. What is left is after cost, {setup.feeBp / 100}% and {usd(setup.feeFixed)} in payment fees,{" "}
        {usd(setup.shipping)} shipping and packaging. Change these in Settings.
      </p>
      {rows.length > 1 && same && (
        <div>
          <button
            type="button"
            className="btn plain"
            onClick={() => rows.slice(1).forEach((v) => set(v.id, "price_minor", same))}
          >
            Use {usd(same)} for all {rows.length}
          </button>
        </div>
      )}
      {rows.map((v) => {
        const price = draft.variant(v, "price_minor"),
          sale = draft.variant(v, "sale_price_minor"),
          packing = draft.variant(v, "packaging_cost_minor"),
          asked = sale ?? price,
          left =
            v.cost_minor !== null && asked
              ? asked -
                v.cost_minor -
                packing -
                setup.shipping -
                setup.feeFixed -
                Math.round((asked * setup.feeBp) / 10000)
              : null;
        const f = (k: string) => ({ name: `variant.${v.id}.${k}`, error: draft.errors[`variant.${v.id}.${k}`] });
        return (
          <fieldset key={v.id} className="group">
            <legend>{v.title === "Default" ? v.sku : `${v.title}, ${v.sku}`}</legend>
            <dl className="facts">
              <div>
                <dt>Cost per unit</dt>
                <dd>
                  {v.cost_minor === null ? "Known once you have stock" : usd(v.cost_minor)}
                  {v.cost_minor !== null && !v.cost_final && <span className="soft"> (estimate)</span>}
                </dd>
              </div>
              <div>
                <dt>What is left per sale</dt>
                <dd className={left !== null && left < 0 ? "error" : ""}>
                  {left === null ? "Needs a cost and a price" : `${usd(left)} (${((left / asked!) * 100).toFixed(0)}%)`}
                </dd>
              </div>
            </dl>
            <div className="fields">
              <Num
                money
                min={1}
                label="Price in dollars"
                {...f("price_minor")}
                name={`price.${v.id}`}
                value={price}
                change={(x) => x && set(v.id, "price_minor", x)}
              />
              <Num
                money
                min={1}
                label="Sale price"
                {...f("sale_price_minor")}
                value={sale}
                change={(x) => set(v.id, "sale_price_minor", x)}
              />
              <Num
                money
                min={1}
                label="Lowest price"
                {...f("min_price_minor")}
                value={draft.variant(v, "min_price_minor")}
                change={(x) => set(v.id, "min_price_minor", x)}
                help="Going below asks for a reason."
              />
              <Num
                money
                label="Packaging cost"
                {...f("packaging_cost_minor")}
                value={packing}
                change={(x) => set(v.id, "packaging_cost_minor", x ?? 0)}
              />
              {sale !== null && (
                <>
                  <Moment
                    label="Sale starts"
                    {...f("sale_from")}
                    value={draft.variant(v, "sale_from")}
                    change={(x) => set(v.id, "sale_from", x)}
                    help="Empty: at once."
                  />
                  <Moment
                    label="Sale ends"
                    {...f("sale_to")}
                    value={draft.variant(v, "sale_to")}
                    change={(x) => set(v.id, "sale_to", x)}
                    help="Empty: until you end it."
                  />
                </>
              )}
            </div>
          </fieldset>
        );
      })}
      {low.length > 0 && (
        <Text
          label={`Why is ${low.map((v) => v.sku).join(", ")} below your lowest price?`}
          name="price_reason"
          value={reason}
          full
          change={(t) => {
            setReason(t);
            low.forEach((v) => draft.set(`variant.${v.id}.price_reason`, t));
          }}
          help="Kept in the price history."
        />
      )}
    </div>
  );
}
