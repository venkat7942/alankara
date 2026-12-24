import type { Tables } from "@/types/database";
import { notFound } from "@/utilities/errors";
import type { Tx } from "./db";

type Table = keyof Tables;
export type Row<T extends Table> = Tables[T];
type Values<T extends Table> = { [K in keyof Tables[T]]?: Tables[T][K] | string };

/** Arrays and objects go in as JSON; everything else is passed through as a bound parameter. */
const encode = (tx: Tx, values: object) =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, v !== null && typeof v === "object" && !(v instanceof Date) ? tx.json(v as never) : v]),
  );

export async function insert<T extends Table>(tx: Tx, table: T, values: Values<T>): Promise<Row<T>> {
  const [row] = await tx`insert into ${tx(table)} ${tx(encode(tx, values) as Record<string, string>)} returning *`;
  return row as Row<T>;
}
/** Inserts unless a unique rule says it is already there. Returns null in that case. */
export async function insertOnce<T extends Table>(tx: Tx, table: T, values: Values<T>): Promise<Row<T> | null> {
  const [row] =
    await tx`insert into ${tx(table)} ${tx(encode(tx, values) as Record<string, string>)} on conflict do nothing returning *`;
  return (row as Row<T>) ?? null;
}
export async function update<T extends Table>(tx: Tx, table: T, id: string, values: Values<T>): Promise<Row<T>> {
  const [row] =
    await tx`update ${tx(table)} set ${tx(encode(tx, values) as Record<string, string>)} where id = ${id} returning *`;
  if (!row) throw notFound(table.replaceAll("_", " "));
  return row as Row<T>;
}
const where = (tx: Tx, match: object) =>
  Object.entries(match).reduce(
    (q, [k, v]) =>
      tx`${q} and ${v === null ? tx`${tx(k)} is null` : Array.isArray(v) ? tx`${tx(k)} = any(${v as string[]})` : tx`${tx(k)} = ${v as string}`}`,
    tx`true`,
  );

export async function find<T extends Table>(
  tx: Tx,
  table: T,
  match: { [K in keyof Tables[T]]?: unknown },
): Promise<Row<T> | null> {
  const [row] = await tx`select * from ${tx(table)} where ${where(tx, match)} limit 1`;
  return (row as Row<T>) ?? null;
}
export async function list<T extends Table>(
  tx: Tx,
  table: T,
  match: { [K in keyof Tables[T]]?: unknown } = {},
  order?: string,
  desc = false,
  limit = 500,
): Promise<Row<T>[]> {
  const rows =
    await tx`select * from ${tx(table)} where ${where(tx, match)} ${order ? tx`order by ${tx(order)} ${desc ? tx`desc` : tx`asc`}` : tx``} limit ${limit}`;
  return [...rows] as unknown as Row<T>[];
}
/** Reads a row and holds it until the transaction ends, so two people cannot act on it at once. */
export async function lock<T extends Table>(tx: Tx, table: T, id: string, label?: string): Promise<Row<T>> {
  const [row] = await tx`select * from ${tx(table)} where id = ${id} for update`;
  if (!row) throw notFound(label ?? table.replaceAll("_", " ").replace(/s$/, ""));
  return row as Row<T>;
}
export async function lockAll<T extends Table>(
  tx: Tx,
  table: T,
  match: { [K in keyof Tables[T]]?: unknown },
): Promise<Row<T>[]> {
  const rows = await tx`select * from ${tx(table)} where ${where(tx, match)} order by id for update`;
  return [...rows] as unknown as Row<T>[];
}
/** Adds to numeric columns without reading them first. */
export async function increment<T extends Table>(
  tx: Tx,
  table: T,
  id: string,
  by: { [K in keyof Tables[T]]?: number },
): Promise<Row<T>> {
  const sets = Object.entries(by).map(([k, v]) => tx`${tx(k)} = ${tx(k)} + ${v as number}`);
  const [row] = await tx`update ${tx(table)} set ${sets.reduce((a, b) => tx`${a}, ${b}`)} where id = ${id} returning *`;
  return row as Row<T>;
}
export async function setStatus<T extends Table>(
  tx: Tx,
  table: T,
  id: string,
  status: string,
  note = "",
  extra: Values<T> = {},
): Promise<Row<T>> {
  await tx`select set_config('app.status_note', ${note}, true)`;
  const row = await update(tx, table, id, { ...extra, status } as Values<T>);
  await tx`select set_config('app.status_note', '', true)`;
  return row;
}
export async function nextNumber(tx: Tx, prefix: string): Promise<string> {
  const [row] = await tx`select app.next_number(${prefix}) as n`;
  return row!.n as string;
}
export async function advisoryLock(tx: Tx, key: string): Promise<void> {
  await tx`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
export async function remove<T extends Table>(tx: Tx, table: T, id: string): Promise<void> {
  await tx`delete from ${tx(table)} where id = ${id}`;
}
