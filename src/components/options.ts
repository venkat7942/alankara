import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import type { Actor } from "@/types/actor";
export const options = <T>(rows: T[], value: (r: T) => string, label: (r: T) => string) =>
  rows.map((r) => ({ value: value(r), label: label(r) }));
export const currencies = (a: Actor) =>
  read(a, (tx) => base.list(tx, "currencies", { active: true }, "code")).then((r) =>
    options(
      r,
      (c) => c.code,
      (c) => `${c.code}, ${c.name}`,
    ),
  );
export const variants = (a: Actor) =>
  read(a, (tx) => views.variantOptions(tx)).then((r) =>
    options(
      r,
      (v) => v.id,
      (v) => v.label,
    ),
  );
export const warehouses = (a: Actor) =>
  read(a, (tx) => base.list(tx, "warehouses", { active: true }, "name")).then((r) =>
    options(
      r,
      (w) => w.id,
      (w) => w.name,
    ),
  );
export const buyableSuppliers = (a: Actor) =>
  read(a, (tx) => base.list(tx, "suppliers", { status: ["approved", "active"] }, "name")).then((r) =>
    options(
      r,
      (s) => s.id,
      (s) => s.name,
    ),
  );
export const today = () => new Date().toISOString().slice(0, 10);
export const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);
