import type { Values } from "@alankara/shared/utilities/fields";

export type SupplierData = {
  name: string;
  legal_name: string;
  contact_name: string;
  email: string;
  phone: string;
  address: Record<string, string>;
  country: string;
  tax_registration: string;
  payment_terms: string;
  payment_terms_days: number | null;
  default_currency: string;
  details: Values;
  /** The supplier being changed, so an unfinished change finds its way back. */
  record?: string;
};
export const NEW_SUPPLIER: SupplierData = {
  name: "",
  legal_name: "",
  contact_name: "",
  email: "",
  phone: "",
  address: {},
  country: "IN",
  tax_registration: "",
  payment_terms: "",
  payment_terms_days: 30,
  default_currency: "INR",
  details: {},
};
