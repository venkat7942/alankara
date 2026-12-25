import { settingsSchema, type Settings } from "@alankara/shared/dto/settings";
import * as base from "@/repositories/base";
import * as common from "@/repositories/common";
import { batchNow, type Tx } from "@/repositories/db";
import type { Actor, Role } from "@alankara/shared/types/actor";
import { forbidden, invalid, notFound } from "@/utilities/errors";
import { toUsdMinor } from "@/utilities/money";
import { today } from "@alankara/shared/utilities/dates";

export { today };

/** Staff with one of these roles, or an administrator. Auditors can only read. */
export function requireRole(actor: Actor, ...roles: Role[]) {
  if (actor.system || actor.roles.includes("admin") || roles.some((r) => actor.roles.includes(r))) return;
  throw forbidden();
}
export function requireStaff(actor: Actor) {
  if (!actor.system && !actor.roles.length) throw forbidden();
}
export function requireSupplier(actor: Actor): string {
  if (!actor.supplierId) throw forbidden();
  return actor.supplierId;
}
/** For actions either side may take: a supplier only on its own records, staff only with the role. */
export function requireOwnerOr(actor: Actor, supplierId: string, ...roles: Role[]) {
  if (actor.supplierId) {
    if (actor.supplierId !== supplierId) throw notFound("That record");
    return;
  }
  requireRole(actor, ...roles);
}

export async function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string,
  details: object = {},
) {
  await base.insert(tx, "audit_events", {
    actor_id: actor.userId,
    actor_label: actor.label,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  });
}
export async function business(tx: Tx) {
  const row = await base.find(tx, "businesses", {});
  if (!row) throw notFound("The business profile");
  return { ...row, settings: settingsSchema.parse(row.settings) as Settings };
}
export async function defaultWarehouse(tx: Tx) {
  const row = await base.find(tx, "warehouses", { is_default: true });
  if (!row) throw invalid("Add a default warehouse in Settings first.");
  return row;
}
export async function rateFor(tx: Tx, currency: string, onDate: string): Promise<{ rate: string; date: string }> {
  if (currency === "USD") return { rate: "1", date: onDate };
  const row = await common.latestRate(tx, currency, onDate);
  if (!row) throw invalid(`Add an exchange rate for ${currency} on or before ${onDate} in Settings first.`);
  return { rate: row.usd_per_unit, date: row.rate_date };
}

type EventType =
  | "supplier.bill.created"
  | "supplier.advance.recorded"
  | "supplier.payment.recorded"
  | "inventory.received"
  | "inventory.adjusted"
  | "inventory.written_off"
  | "freight.recorded"
  | "customs.recorded"
  | "sales.invoice.created"
  | "customer.payment.received"
  | "order.fulfilled"
  | "customer.refund.completed"
  | "supplier.credit.created"
  | "supplier.refund.received"
  | "shopify.fee.recorded"
  | "shopify.payout.received"
  | "foreign_exchange.adjustment";
/** Adds a line to the financial register for Druthion Books, inside the caller's transaction. The key makes a repeat harmless. */
export async function recordFinancial(
  tx: Tx,
  e: {
    type: EventType;
    sourceType: string;
    sourceId: string;
    key: string;
    date?: string;
    currency: string;
    amount: number;
    rate?: string;
    usd?: number;
    lines?: object[];
    refs?: object;
  },
) {
  const b = await base.find(tx, "businesses", {});
  await base.insertOnce(tx, "financial_events", {
    business_id: b!.id,
    type: e.type,
    source_type: e.sourceType,
    source_id: e.sourceId,
    idempotency_key: `${e.type}:${e.key}`,
    transaction_date: e.date ?? today(),
    currency: e.currency,
    amount_minor: e.amount,
    fx_rate: e.currency === "USD" ? null : (e.rate ?? null),
    usd_minor: e.usd ?? (e.currency === "USD" ? e.amount : e.rate ? toUsdMinor(e.amount, e.rate) : null),
    lines: e.lines ?? [],
    refs: e.refs ?? {},
  });
}
export async function queue(tx: Tx, destination: "shopify" | "email", type: string, key: string, payload: object) {
  // Sample data is never sent anywhere. A later step on a sample order writes to a sample address, which is not real either.
  const to = (payload as { to?: string }).to ?? "",
    sample = batchNow() || /^sample\..*@example\.com$/.test(to);
  await base.insertOnce(tx, "outbox", {
    destination,
    type,
    idempotency_key: key,
    payload,
    ...(sample && { status: "cancelled" }),
  });
}
export async function email(
  tx: Tx,
  key: string,
  to: string,
  subject: string,
  paragraphs: string[],
  link?: { label: string; url: string },
) {
  if (to) await queue(tx, "email", "message", key, { to, subject, paragraphs, link });
}
