import type { Values } from "@alankara/shared/utilities/fields";

export type ShipmentData = {
  supplier_id: string;
  /** Units of each order line that travel in it. */
  units: Record<string, number | null>;
  carried: boolean;
  carried_by: string;
  origin: string;
  origin_country: string;
  carrier: string;
  tracking_number: string;
  airway_bill: string;
  customs_classification: string;
  expected_at: string;
  cartons: number | null;
  weight_g: number | null;
  details: Values;
};
