import type { FieldRow } from "@alankara/shared/dto/catalog";
import { showValue, visible, type Values } from "@alankara/shared/utilities/fields";

/** Your own fields in a step form: what is still missing, and what the review shows. */
export const detailProblems = (step: string, fields: FieldRow[], values: Values) =>
  fields
    .filter((f) => f.active && f.required && visible(f, values) && values[f.key] === undefined)
    .map((f) => ({ step, field: `details.${f.key}`, label: f.label, message: `Fill in ${f.label}.` }));
export const detailFacts = (fields: FieldRow[], values: Values): [string, string][] =>
  fields.filter((f) => values[f.key] !== undefined).map((f) => [f.label, showValue(f, values[f.key])]);
export const withDetail = (values: Values, key: string, value: Values[string] | null): Values =>
  Object.fromEntries([...Object.entries(values).filter(([k]) => k !== key), ...(value === null ? [] : [[key, value]])]);
