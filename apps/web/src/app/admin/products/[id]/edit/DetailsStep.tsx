"use client";
import { showValue } from "@alankara/shared/utilities/fields";
import DetailsForm from "@/components/DetailsForm";
import { Num, Pick, Text } from "@/components/inputs";
import type { Part } from "./ProductSteps";

export default function DetailsStep({ draft: d, setup, fields }: Part) {
  const text = (key: Parameters<typeof d.get>[0]) => ({
    name: key,
    value: String(d.get(key) ?? ""),
    error: d.errors[key],
    change: (v: string) => d.set(key, v),
  });
  const num = (key: "length_mm" | "width_mm" | "height_mm") => ({
    name: key,
    value: d.get(key) || null,
    error: d.errors[key],
    change: (v: number | null) => d.set(key, v ?? 0),
  });
  const kept = Object.keys(d.values).filter((k) => !fields.some((f) => f.key === k));
  return (
    <div className="stack">
      <fieldset className="group">
        <legend>Name and words</legend>
        <div className="fields">
          <Text {...text("name")} label="Product name" max={200} required full />
          <Text
            {...text("short_description")}
            label="Short description"
            max={300}
            full
            help="One line under the name on your website."
          />
          <Text {...text("description")} label="Description" long max={5000} required />
          <Text {...text("brand")} label="Brand" max={100} />
          <Pick {...text("unit")} label="Sold as" options={setup.units} />
          <Text
            {...text("origin_country")}
            label="Made in (country code)"
            max={2}
            change={(v) => d.set("origin_country", v.toUpperCase())}
          />
        </div>
      </fieldset>
      <DetailsForm
        fields={fields}
        values={d.values}
        errors={d.errors}
        change={(k, v) => d.set(`details.${k}`, v)}
        sections={setup.sections}
      />
      <fieldset className="group">
        <legend>Care and size of the piece</legend>
        <div className="fields">
          <Text {...text("care_instructions")} label="Care instructions" long max={2000} />
          <Num {...num("length_mm")} label="Length in mm" />
          <Num {...num("width_mm")} label="Width in mm" />
          <Num {...num("height_mm")} label="Height in mm" />
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Import check</legend>
        <p className="soft">
          Only you see this. It also counts for goods you carry yourself: confirm that the product may enter the country
          and may be sold there.
        </p>
        <div className="fields">
          <Pick
            {...text("compliance_status")}
            label="Result"
            options={[
              { value: "pending", label: "Not checked yet" },
              { value: "cleared", label: "Checked, may be sold" },
              { value: "blocked", label: "Not allowed" },
            ]}
          />
          <Text {...text("hs_code")} label="Customs code (HS)" max={20} />
          <Text {...text("compliance_notes")} label="Notes" long max={2000} />
        </div>
      </fieldset>
      {kept.length > 0 && (
        <fieldset className="group">
          <legend>Kept from another category</legend>
          <p className="soft">
            This category does not ask for these. Customers do not need them to be right, so remove what no longer fits.
          </p>
          <ul className="log">
            {kept.map((k) => {
              const f = setup.fields.find((x) => x.key === k);
              return (
                <li key={k} className="row between">
                  <span>
                    {f?.label ?? k}: {f ? showValue(f, d.values[k]) : String(d.values[k])}
                  </span>
                  <button type="button" className="link" onClick={() => d.set(`details.${k}`, null)}>
                    Remove {f?.label ?? k}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
    </div>
  );
}
