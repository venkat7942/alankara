export const ROLES = ["admin", "procurement", "warehouse", "sales", "fulfillment", "finance", "auditor"] as const;
export type Role = (typeof ROLES)[number];
export type Actor = {
  userId: string | null;
  email: string;
  label: string;
  roles: Role[];
  supplierId: string | null;
  system?: boolean;
};
export const SYSTEM: Actor = { userId: null, email: "", label: "system", roles: [], supplierId: null, system: true };
