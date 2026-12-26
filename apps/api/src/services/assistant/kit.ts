import { z } from "zod";
import type { ConfirmCard, Level, Part } from "@alankara/shared/dto/assistant";
import type { Actor, Role } from "@alankara/shared/types/actor";
import { addDays, daysAgo, today } from "@alankara/shared/utilities/dates";
import { formatMoney } from "@alankara/shared/utilities/money";
import type { Usage } from "@/integrations/ai";
import * as config from "@/services/config";
import * as reads from "@/services/reads";
import { invalid, notFound } from "@/utilities/errors";

/** One question, as every action sees it. */
export type Talk = {
  actor: Actor;
  conversation: string;
  signal?: AbortSignal;
  /** The record that is open next to the conversation. */
  record?: { type: string; id: string };
  /** Counted here too, because reading a file is a question of its own. */
  used: Usage;
};
/** Cards for the person, and the same facts in a compact form for the model. */
export type Found = { parts: Part[]; data: unknown };
/** The exact change, as the card shows it. `version` is what the record looked like, so a later change is noticed. */
export type Look = {
  title: string;
  action: string;
  facts: [string, string][];
  table?: ConfirmCard["table"];
  warnings?: string[];
  fields?: Field[];
  version?: unknown;
  entity?: [type: string, id: string];
  /** Raises the level, such as for many records at once. */
  level?: "high";
  form?: string;
};
export type Done = { text: string; href?: string; label?: string; entity?: [type: string, id: string]; data?: unknown };
type Base<S extends z.ZodObject> = {
  name: string;
  module: string;
  /** What it does, in the words of the Settings page. */
  title: string;
  /** What the model is told about it. */
  about: string;
  /** Who may use it, next to an administrator. Nothing: every member of staff. The service checks again. */
  roles?: Role[];
  input: S;
};
export type Prepared<E> = { exact: E } | { found: Found };
export type Action = Omit<Base<z.ZodObject>, "input"> & {
  level: Level;
  input: z.ZodObject;
  run?: (t: Talk, said: never) => Promise<Found>;
  exact?: z.ZodType;
  /** Turns what was said into exact values, or answers with what is still missing. */
  prepare?: (t: Talk, said: never) => Promise<Prepared<unknown>>;
  look?: (t: Talk, exact: never) => Promise<Look>;
  act?: (t: Talk, exact: never, id: string) => Promise<Done>;
  /** Keeps an unfinished form in step after the card was edited. */
  kept?: (t: Talk, exact: never) => Promise<unknown>;
};
export const reading = <S extends z.ZodObject>(
  a: Base<S> & { run: (t: Talk, said: z.output<S>) => Promise<Found> },
): Action => ({ ...a, level: "read" }) as unknown as Action;
export const changing = <S extends z.ZodObject, E extends z.ZodType>(
  a: Base<S> & {
    level?: "change" | "high";
    exact: E;
    prepare: (t: Talk, said: z.output<S>) => Promise<Prepared<z.input<E>>>;
    look: (t: Talk, exact: z.output<E>) => Promise<Look>;
    act: (t: Talk, exact: z.output<E>, id: string) => Promise<Done>;
    kept?: (t: Talk, exact: z.output<E>) => Promise<unknown>;
  },
): Action => ({ level: "change", ...a }) as unknown as Action;

/** More than one record fits. The person chooses with a button; nothing is guessed. */
export class Unclear extends Error {
  constructor(
    message: string,
    public options: { label: string; say: string }[],
  ) {
    super(message);
  }
}
/** People type Decor for Décor. Only the accents of Latin letters are left out, so Telugu keeps its vowel signs. */
const loose = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .trim()
    .toLowerCase();
export const same = (a: string, b: string) => loose(a) === loose(b);
const isId = (v: string) => z.uuid().safeParse(v).success;
type Choice = { id: string; label: string; names: string[] };
/** The one record that is meant: by id, by an exact name or number, or because only one fits. */
export function choose<T>(rows: T[], said: string, what: string, of: (row: T) => Choice): T {
  const all = rows.map((row) => ({ row, ...of(row) })),
    exact = all.filter((x) => x.id === said || x.names.some((n) => n && same(n, said))),
    fits = exact.length ? exact : all.filter((x) => x.names.some((n) => loose(n).includes(loose(said))));
  if (fits.length === 1) return fits[0]!.row;
  if (!fits.length) throw notFound(`${what} “${said}”`);
  throw new Unclear(
    `Which ${what.toLowerCase()} do you mean by “${said}”?`,
    fits.slice(0, 8).map((x) => ({ label: x.label, say: x.label })),
  );
}
export const nullish = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? undefined);
/** How the model names a record: an id it was given, or the words the person used. */
export const record = (what: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe(`${what}: the id you were given, or its name or number as the person said it.`);
export const money = z
  .union([z.number(), z.string().max(30)])
  .describe("An amount in the main unit of the currency, such as 1500 or 19.99. Never cents.");
export const date = z.iso.date().describe("A day as YYYY-MM-DD.");
export const phrase = (most = 200) => nullish(z.string().trim().max(most));
/** 1500 or "1,500.50" as whole cents or paise. */
export function cents(v: number | string): number {
  const t = String(v).replace(/[,₹$\s]/g, "");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(t)) throw invalid(`“${v}” is not an amount. Write it like 1500 or 19.99.`);
  return Math.round(Number(t) * 100);
}
export const usd = (n: number | null | undefined) => formatMoney(n, "USD");
export const cash = formatMoney;
export const words = (v: string) => {
  const t = v.replaceAll("_", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
/** A day as people read it. */
export const day = (v: string | Date | null) =>
  v
    ? new Date(typeof v === "string" ? `${v.slice(0, 10)}T12:00:00Z` : v).toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: typeof v === "string" ? "UTC" : undefined,
      })
    : "";
/** The words the owner chose for statuses. */
export async function statusWord(t: Talk, entity: string) {
  const { labels } = await config.statusWords(t.actor);
  return (status: string) => labels.find((l) => l.entity === entity && l.status === status)?.label || words(status);
}
/** Every field a person can change on a card, in the form the screens use. */
export type Field = {
  name: string;
  label: string;
  type?: "text" | "date" | "textarea" | "number" | "money" | "percent" | "select" | "checkbox" | "rows";
  value?: string | number | boolean | null;
  required?: boolean;
  full?: boolean;
  options?: { value: string; label: string }[];
  empty?: string;
  columns?: Field[];
  rows?: { label?: string; fixed?: Record<string, unknown>; values?: Record<string, string | number | null> }[];
};
export type Page<T> = { rows: T[]; more: boolean };
/** Every row of a list, up to a few hundred, for questions a list cannot be filtered by. */
export async function every<T>(get: (page: number) => Promise<Page<T>>, most = 8): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= most; page++) {
    const p = await get(page);
    all.push(...p.rows);
    if (!p.more) break;
  }
  return all;
}
const SHOWN = 12;
/** A table for the person and the same rows for the model. */
export function table<T>(
  title: string,
  rows: T[],
  o: {
    columns: [label: string, cell: (row: T) => string | number, right?: boolean][];
    href?: (row: T) => string;
    photo?: (row: T) => string | null;
    alert?: (row: T) => boolean;
    id?: (row: T) => string;
    empty: string;
    more?: { label: string; href: string };
    /** There are more rows in the database than were read. */
    cut?: boolean;
  },
): Found {
  const shown = rows.slice(0, SHOWN);
  return {
    parts: [
      {
        kind: "table",
        title: rows.length ? `${title}: ${rows.length}${o.cut ? " or more" : ""}` : title,
        columns: o.columns.map(([label, , right]) => ({ label, ...(right ? { right } : {}) })),
        rows: shown.map((r) => ({
          href: o.href?.(r),
          ...(o.photo ? { photo: o.photo(r) } : {}),
          ...(o.alert?.(r) ? { alert: true } : {}),
          cells: o.columns.map(([, cell]) => String(cell(r))),
        })),
        empty: o.empty,
        more: rows.length ? o.more : undefined,
      },
    ],
    data: {
      count: rows.length,
      ...(o.cut ? { count_is: "at least" } : {}),
      ...(rows.length > SHOWN ? { shown: SHOWN } : {}),
      rows: shown.map((r) => ({
        ...(o.id ? { id: o.id(r) } : {}),
        ...Object.fromEntries(o.columns.map(([label, cell]) => [label, cell(r)])),
      })),
    },
  };
}
export const join = (...found: Found[]): Found => ({
  parts: found.flatMap((f) => f.parts),
  data: found.length === 1 ? found[0]!.data : found.map((f) => f.data),
});
export const PERIODS = ["today", "yesterday", "last_7_days", "last_30_days", "this_month", "last_month"] as const;
export function periodOf(p: (typeof PERIODS)[number]): { from: string; to: string; label: string } {
  const now = today(),
    first = `${now.slice(0, 7)}-01`,
    before = addDays(first, -1);
  return {
    today: { from: now, to: now, label: "Today" },
    yesterday: { from: daysAgo(1), to: daysAgo(1), label: "Yesterday" },
    last_7_days: { from: daysAgo(6), to: now, label: "Last 7 days" },
    last_30_days: { from: daysAgo(29), to: now, label: "Last 30 days" },
    this_month: { from: first, to: now, label: "This month" },
    last_month: { from: `${before.slice(0, 7)}-01`, to: before, label: "Last month" },
  }[p];
}

const LIVE = ["draft", "active"];
export type ProductRow = Awaited<ReturnType<typeof reads.products>>["rows"][number];
export async function pickProduct(t: Talk, said: string): Promise<ProductRow> {
  if (isId(said)) {
    const p = await reads.product(t.actor, said);
    const { rows } = await reads.products(t.actor, { search: p.name, status: ["draft", "active", "archived"] }),
      row = rows.find((r) => r.id === said);
    if (row) return row;
  }
  // A label from a choice button, such as "Lotus saree (SAR-001)".
  const code = /\(([A-Za-z0-9._-]{2,60})\)$/.exec(said)?.[1],
    { rows } = await reads.products(t.actor, { search: code ?? said, status: LIVE });
  return choose(rows, code ?? said, "Product", (p) => ({
    id: p.id,
    label: p.skus ? `${p.name} (${p.skus.split(", ")[0]})` : p.name,
    names: [p.name, ...(p.skus?.split(", ") ?? [])],
  }));
}
export type Variant = Awaited<ReturnType<typeof reads.options>>["variants"][number];
export function chooseVariant(all: Variant[], said: string): Variant {
  const mine = all.filter((v) => v.product_id === said);
  if (mine.length === 1) return mine[0]!;
  return choose(mine.length ? mine : all, mine.length ? "" : said, "Product", (v) => ({
    id: v.id,
    label: v.label,
    names: [v.sku, v.label, v.label.slice(v.sku.length + 2)],
  }));
}
export const pickVariant = async (t: Talk, said: string) =>
  chooseVariant((await reads.options(t.actor)).variants, said);
export const pickSupplier = async (t: Talk, said: string) =>
  choose((await reads.options(t.actor)).suppliers, said, "Supplier", (s) => ({
    id: s.id,
    label: s.name,
    names: [s.name],
  }));
export const pickCategory = async (t: Talk, said: string) => {
  const all = await config.categories(t.actor);
  return choose(all, said, "Category", (c) => {
    const up = all.find((x) => x.id === c.parent_id)?.name;
    return {
      id: c.id,
      label: up ? `${c.name} in ${up}` : c.name,
      names: [c.name, c.name_local, up ? `${c.name} in ${up}` : ""],
    };
  });
};
type Numbered = { id: string; number: string };
/** A record that people call by its number. */
const numbered =
  <T extends Numbered>(
    what: string,
    list: (t: Talk, search: string) => Promise<Page<T>>,
    one: (t: Talk, id: string) => Promise<Numbered>,
    name: (row: T) => string,
  ) =>
  async (t: Talk, said: string): Promise<T> => {
    const id = isId(said),
      code = id ? (await one(t, said)).number : (/^#?[A-Z]*-?\d[\w-]*/.exec(said.trim())?.[0] ?? said),
      { rows } = await list(t, code);
    return choose(rows, id ? said : code, what, (r) => ({
      id: r.id,
      label: `${r.number}, ${name(r)}`,
      names: [r.number, name(r)],
    }));
  };
export const pickOrder = numbered(
  "Order",
  (t, search) => reads.orders(t.actor, { search }),
  (t, id) => reads.order(t.actor, id),
  (o) => o.customer || "no name",
);
export const pickPurchaseOrder = numbered(
  "Purchase order",
  (t, search) => reads.purchaseOrders(t.actor, { search }),
  (t, id) => reads.purchaseOrder(t.actor, id),
  (o) => o.supplier_name,
);
export const pickShipment = numbered(
  "Shipment",
  (t, search) => reads.shipments(t.actor, { search }),
  (t, id) => reads.shipment(t.actor, id),
  (h) => h.supplier_name,
);
export const pickBill = numbered(
  "Bill",
  (t, search) => reads.bills(t.actor, { search }),
  (t, id) => reads.bill(t.actor, id),
  (b) => b.supplier_name,
);
/** A shelf. With only one in the business there is nothing to ask. */
export async function pickBin(t: Talk, said: string | undefined, warehouse?: string) {
  const bins = (await reads.options(t.actor)).bins.filter((b) => !warehouse || b.warehouse_id === warehouse);
  if (!bins.length) throw invalid("Add a bin in Settings, Warehouses first.");
  if (!said && bins.length > 1)
    throw new Unclear(
      "Which bin?",
      bins.slice(0, 8).map((b) => ({ label: b.label, say: `Bin ${b.label}` })),
    );
  return said
    ? choose(bins, said.replace(/^bin /i, ""), "Bin", (b) => ({ id: b.id, label: b.label, names: [b.label] }))
    : bins[0]!;
}
export const pickReturn = async (t: Talk, said: string) =>
  choose(await reads.returns(t.actor), said, "Return", (r) => ({
    id: r.id,
    label: `${r.number}, order ${r.order_number}`,
    names: [r.number, r.order_number],
  }));
