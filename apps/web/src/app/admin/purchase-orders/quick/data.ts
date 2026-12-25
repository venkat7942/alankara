import type { Values } from "@alankara/shared/utilities/fields";
import type { Line } from "@/components/lines";

export type QuickData = {
  supplier_id: string;
  shop: { name: string; phone: string; place: string };
  invoice_number: string;
  invoice_date: string;
  currency: string;
  fx_rate: string;
  lines: Line[];
  tax_minor: number | null;
  tax_back: boolean;
  total_minor: number | null;
  paid: boolean;
  amount_minor: number | null;
  method: string;
  reference: string;
  paid_on: string;
  carried: boolean;
  carried_by: string;
  warehouse_id: string;
  notes: string;
  details: Values;
};
