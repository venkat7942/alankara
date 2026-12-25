/** Rules of the configurable fields. The API and the screens both use these, so they always agree. */
export const KINDS = ["choice", "multi_choice", "text", "long_text", "number", "date", "yes_no"] as const;
export type Kind = (typeof KINDS)[number];
export type Choice = { value: string; label: string; group_value: string; swatch: string; active: boolean };
export type Value = string | number | boolean | string[];
export type Values = Record<string, Value>;
export type FieldDef = {
  id: string;
  key: string;
  label: string;
  help: string;
  kind: Kind;
  unit: string;
  required: boolean;
  default_value: Value | null;
  makes_variants: boolean;
  show_if: { field?: string; in?: string[] };
  section: string;
  sort: number;
  active: boolean;
  choices: Choice[];
};
export type Problem = { key: string; message: string };

const answers = (v: Value | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [String(v)]);
/** A field with a condition is asked for only while the other field has one of the wanted answers. */
export const visible = (f: Pick<FieldDef, "show_if">, values: Values) =>
  !f.show_if.field || answers(values[f.show_if.field]).some((x) => f.show_if.in?.includes(x));

/**
 * Checks the answers of a record. `stored` holds what was saved before: a choice that was switched off since then stays
 * valid there. Answers to fields the record no longer has are kept and named in `orphans`, never dropped silently.
 */
export function checkDetails(
  fields: FieldDef[],
  given: Record<string, unknown>,
  stored: Values = {},
  complete = false,
) {
  const values: Values = {},
    problems: Problem[] = [],
    known = new Map(fields.map((f) => [f.key, f]));
  for (const [key, raw] of Object.entries(given)) {
    if (raw === null || raw === undefined || raw === "" || (Array.isArray(raw) && !raw.length)) continue;
    const f = known.get(key);
    if (!f) {
      values[key] = raw as Value;
      continue;
    }
    const fail = (message: string) => void problems.push({ key, message }),
      allowed = (v: string) => f.choices.some((c) => c.value === v && (c.active || answers(stored[key]).includes(v)));
    switch (f.kind) {
      case "choice":
        if (typeof raw === "string" && allowed(raw)) values[key] = raw;
        else fail(`Choose one of the answers for ${f.label}.`);
        break;
      case "multi_choice": {
        const list = Array.isArray(raw) ? raw.map(String) : [String(raw)];
        if (list.every(allowed)) values[key] = [...new Set(list)];
        else fail(`Choose from the answers for ${f.label}.`);
        break;
      }
      case "number": {
        const n = Number(raw);
        if (Number.isFinite(n) && Math.abs(n) < 1e9) values[key] = n;
        else fail(`Enter a number for ${f.label}.`);
        break;
      }
      case "date":
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(raw)) && !Number.isNaN(Date.parse(String(raw))))
          values[key] = String(raw);
        else fail(`Enter a date for ${f.label}.`);
        break;
      case "yes_no":
        values[key] = raw === true || raw === "true" || raw === "yes";
        break;
      default: {
        const text = String(raw).trim(),
          max = f.kind === "text" ? 200 : 4000;
        if (text.length > max) fail(`${f.label} can have up to ${max} characters.`);
        else if (text) values[key] = text;
      }
    }
  }
  if (complete)
    for (const f of fields)
      if (f.active && f.required && !f.makes_variants && visible(f, values) && values[f.key] === undefined)
        if (!problems.some((p) => p.key === f.key)) problems.push({ key: f.key, message: `Fill in ${f.label}.` });
  return { values, problems, orphans: Object.keys(values).filter((k) => !known.has(k)) };
}
export const choiceLabel = (f: Pick<FieldDef, "choices"> | undefined, value: string) =>
  f?.choices.find((c) => c.value === value)?.label ?? value.replaceAll("_", " ");
/** An answer as people read it. */
export function showValue(f: FieldDef, v: Value | undefined): string {
  if (v === undefined || v === null) return "";
  if (f.kind === "yes_no") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map((x) => choiceLabel(f, x)).join(", ");
  if (f.kind === "choice") return choiceLabel(f, String(v));
  return f.unit ? `${v} ${f.unit}` : String(v);
}
/** Every combination of the chosen options: color × size. */
export function combinations(options: Record<string, string[]>): Record<string, string>[] {
  return Object.entries(options)
    .filter(([, v]) => v.length)
    .reduce<Record<string, string>[]>(
      (all, [key, values]) => all.flatMap((c) => values.map((v) => ({ ...c, [key]: v }))),
      [{}],
    )
    .filter((c) => Object.keys(c).length);
}
export const slugOf = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-$/, "");
/** Stored answers in words: { color: "red", size: "s" } becomes "Red, S". Older names without a field stay as they are. */
export const optionText = (values: Record<string, Value>, fields: FieldDef[]) =>
  Object.entries(values)
    .map(([k, v]) => {
      const f = fields.find((x) => x.key === k);
      return f ? showValue(f, v) : `${k}: ${v}`;
    })
    .join(", ");
