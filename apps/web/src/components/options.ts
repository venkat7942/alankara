import { cache } from "react";
import { api } from "@/client/api";
export const options = <T>(rows: T[], value: (r: T) => string, label: (r: T) => string) =>
  rows.map((r) => ({ value: value(r), label: label(r) }));
const named = (rows: { id: string; name: string }[]) =>
  options(
    rows,
    (r) => r.id,
    (r) => r.name,
  );
const labelled = (rows: { id: string; label: string }[]) =>
  options(
    rows,
    (r) => r.id,
    (r) => r.label,
  );
/** Everything a form can choose from, asked once for each page. */
export const choices = cache(async () => {
  const o = await api.get("/options");
  return {
    ...o,
    currencies: options(
      o.currencies,
      (c) => c.code,
      (c) => `${c.code}, ${c.name}`,
    ),
    variants: labelled(o.variants),
    bins: o.bins.map((b) => ({ value: b.id, label: b.label, warehouse_id: b.warehouse_id })),
    warehouses: named(o.warehouses),
    buyable: named(o.suppliers.filter((s) => ["approved", "active"].includes(s.status))),
  };
});
