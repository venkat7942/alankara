import { connected } from "@/config/env";
import { books } from "@/integrations/books/adapter";
import { resend } from "@/integrations/email/adapter";
import { ProviderError } from "@/integrations/types";
import * as base from "@/repositories/base";
import * as integration from "@/repositories/integration";
import { read, write } from "@/repositories/db";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { conflict } from "@/utilities/errors";
import { audit, requireRole } from "./common";
import * as sales from "@/repositories/sales";
import { forgetOld } from "./assistant/chat";
import { expireHolds } from "./orders";
import * as shopify from "./shopify";

const explain = (e: unknown) => ({
  message: e instanceof Error ? e.message.slice(0, 500) : "Unknown error",
  retryable: !(e instanceof ProviderError) || e.retryable,
});
type Count = { sent: number; failed: number };

async function drainOutbox(
  destination: "shopify" | "email",
  send: (row: base.Row<"outbox">) => Promise<string>,
): Promise<Count> {
  const count = { sent: 0, failed: 0 };
  for (let round = 0; round < 10; round++) {
    const rows = await write(SYSTEM, (tx) => integration.claim(tx, "outbox", 5, destination));
    if (!rows.length) break;
    for (const row of rows) {
      try {
        const reference = await send(row);
        await write(SYSTEM, (tx) => integration.delivered(tx, "outbox", row.id, reference));
        count.sent++;
      } catch (e) {
        const x = explain(e);
        await write(SYSTEM, (tx) => integration.failed(tx, "outbox", row.id, row.attempts, x.message, x.retryable));
        count.failed++;
      }
    }
  }
  return count;
}
export const sendToShopify = () =>
  connected.shopify() ? drainOutbox("shopify", shopify.deliver) : Promise.resolve({ sent: 0, failed: 0 });
export const sendEmails = () =>
  connected.email()
    ? drainOutbox(
        "email",
        async (row) =>
          (
            await resend.send({
              ...(row.payload as { to: string; subject: string; paragraphs: string[] }),
              key: row.idempotency_key,
            })
          ).reference,
      )
    : Promise.resolve({ sent: 0, failed: 0 });

export const booksEnvelope = (e: base.Row<"financial_events">) => ({
  version: "1",
  event_id: e.id,
  business_id: e.business_id,
  type: e.type,
  source_type: e.source_type,
  source_record_id: e.source_id,
  transaction_date: e.transaction_date,
  currency: e.currency,
  amount_minor: e.amount_minor,
  exchange_rate: e.fx_rate,
  usd_amount_minor: e.usd_minor,
  lines: e.lines,
  references: e.refs,
  idempotency_key: e.idempotency_key,
  created_at: e.created_at.toISOString(),
});
/** Oldest first. Stops at the first failure that may pass by itself, so later events do not overtake it. */
export async function sendToBooks(): Promise<Count> {
  const count = { sent: 0, failed: 0 };
  if (!connected.books()) return count;
  for (let round = 0; round < 20; round++) {
    const rows = await write(SYSTEM, (tx) => integration.claim(tx, "financial_events", 10));
    if (!rows.length) break;
    for (const [i, row] of rows.entries()) {
      try {
        const { reference } = await books.send(booksEnvelope(row));
        await write(SYSTEM, (tx) => integration.delivered(tx, "financial_events", row.id, reference));
        count.sent++;
      } catch (e) {
        const x = explain(e);
        count.failed++;
        await write(SYSTEM, async (tx) => {
          await integration.failed(tx, "financial_events", row.id, row.retry_count, x.message, x.retryable);
          if (x.retryable)
            for (const later of rows.slice(i + 1))
              await base.update(tx, "financial_events", later.id, { status: "pending", locked_until: null });
        });
        if (x.retryable) return count;
      }
    }
  }
  return count;
}
export async function handleWebhooks(): Promise<Count> {
  const count = { sent: 0, failed: 0 };
  if (!connected.shopify()) return count;
  for (let round = 0; round < 10; round++) {
    const rows = await write(SYSTEM, (tx) => integration.claim(tx, "webhook_inbox", 5));
    if (!rows.length) break;
    for (const row of rows) {
      try {
        const result = await shopify.handleWebhook(row);
        await write(SYSTEM, (tx) => integration.webhookDone(tx, row.id, result));
        count.sent++;
      } catch (e) {
        await write(SYSTEM, (tx) => integration.webhookFailed(tx, row.id, row.attempts, explain(e).message));
        count.failed++;
      }
    }
  }
  return count;
}
/** Asks Books about events we could not confirm, for example when its answer was lost on the way. */
export async function reconcileBooks() {
  const rows = await read(SYSTEM, (tx) =>
    base.list(tx, "financial_events", { status: ["failed", "dead"] }, "created_at", false, 200),
  );
  let confirmed = 0;
  for (const row of rows) {
    const found = await books.lookup(row.id);
    if (found) {
      await write(SYSTEM, (tx) => integration.delivered(tx, "financial_events", row.id, found.reference));
      confirmed++;
    }
  }
  return { checked: rows.length, confirmed };
}

const JOBS = {
  webhooks: { provider: "shopify", run: handleWebhooks },
  shopify: { provider: "shopify", run: sendToShopify },
  books: { provider: "books", run: sendToBooks },
  email: { provider: "email", run: sendEmails },
  orders: { provider: "shopify", run: () => shopify.importRecent(72) },
  inventory: { provider: "shopify", run: shopify.reconcileInventory },
  payouts: { provider: "shopify", run: shopify.importPayouts },
  books_reconcile: { provider: "books", run: reconcileBooks },
  expire_holds: {
    provider: "alankara",
    run: async () => ({
      released: await expireHolds(),
      closed: await write(SYSTEM, sales.sweep),
      forgotten: await forgetOld(),
    }),
  },
} as const;
export type JobName = keyof typeof JOBS;
export const JOB_NAMES = Object.keys(JOBS) as [JobName, ...JobName[]];
const ready = (name: JobName) => {
  const p = JOBS[name].provider;
  return p === "alankara" || connected[p]();
};

export async function runJob(name: JobName) {
  const job = JOBS[name];
  if (!ready(name)) return { job: name, skipped: "not connected" };
  const run = await write(SYSTEM, (tx) => base.insert(tx, "sync_runs", { provider: job.provider, job: name }));
  try {
    const result = await job.run();
    await write(SYSTEM, (tx) =>
      base.update(tx, "sync_runs", run.id, {
        ok: !("failed" in result && result.failed),
        summary: result,
        finished_at: new Date(),
      }),
    );
    return { job: name, ...result };
  } catch (e) {
    const { message } = explain(e);
    await write(SYSTEM, (tx) =>
      base.update(tx, "sync_runs", run.id, { ok: false, summary: { error: message }, finished_at: new Date() }),
    );
    return { job: name, error: message };
  }
}
/** What the scheduler runs. Each job stands alone, so one failing provider does not stop the rest. */
export async function runScheduled(names: JobName[]) {
  const out = [];
  for (const n of names) out.push(await runJob(n));
  return out;
}
export async function runByHand(actor: Actor, name: JobName) {
  requireRole(actor, JOBS[name].provider === "books" ? "finance" : "sales");
  if (!ready(name)) throw conflict("That connection is not set up yet.");
  return runJob(name);
}
/** Sends what a request just queued, after its answer is on the way. Failures wait for the scheduler. */
export async function flush() {
  await handleWebhooks();
  await sendToShopify();
  await sendToBooks();
  await sendEmails();
}

export function retry(actor: Actor, table: "outbox" | "financial_events" | "webhook_inbox", id: string | null) {
  requireRole(actor, table === "financial_events" ? "finance" : "sales");
  return write(actor, async (tx) => {
    const count = id ? Number(await integration.requeue(tx, table, id)) : await integration.requeueAll(tx, table);
    if (id && !count) throw conflict("Only failed items can be tried again.");
    await audit(tx, actor, "integration.retry", table, id ?? "all", { count });
    return { queued: count };
  });
}
