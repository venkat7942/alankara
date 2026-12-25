import type { Moment } from "@alankara/shared/utilities/buying";
import type { Values } from "@alankara/shared/utilities/fields";
import type { Line } from "@/components/lines";

export type TermLine = { key: string; due_when: Moment; due_on: string; percent: number | null };
export type OrderData = {
  supplier_id: string;
  warehouse_id: string;
  currency: string;
  expected_ship_date: string;
  incoterm: string;
  lines: Line[];
  tax_cost_minor: number | null;
  tax_recoverable_minor: number | null;
  terms: TermLine[];
  notes: string;
  details: Values;
  requisition_ids: string[];
  /** The order being changed, so an unfinished change finds its way back. */
  record?: string;
};
export const term = (due_when: Moment, percent: number | null, due_on = ""): TermLine => ({
  key: Math.random().toString(36).slice(2, 9),
  due_when,
  due_on,
  percent,
});
