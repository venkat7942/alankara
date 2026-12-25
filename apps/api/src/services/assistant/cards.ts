import { createHash } from "node:crypto";

import type { ConfirmCard } from "@alankara/shared/dto/assistant";
import type { Actor } from "@alankara/shared/types/actor";
import * as store from "@/repositories/assistant";
import * as base from "@/repositories/base";
import { read, write } from "@/repositories/db";
import { requireStaff } from "@/services/common";
import { AppError, conflict, forbidden, invalid, notFound, translate } from "@/utilities/errors";
import type { Action, Field, Look, Talk } from "./kit";
import { actionOf, mayUse } from "./registry";

type Row = base.Row<"assistant_actions">;
/** The same values always give the same text, whatever order the database kept them in. */
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join()}]`
    : v && typeof v === "object"
      ? `{${Object.entries(v)
          .filter(([, x]) => x !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
          .join()}}`
      : JSON.stringify(v ?? null);
/** Stands for exactly what the person saw: the values, and the record as it was. */
const fingerprint = (a: Action, exact: unknown, { fields: _, ...look }: Look) =>
  createHash("sha256")
    .update(stable(JSON.parse(JSON.stringify([a.name, exact, look]))))
    .digest("hex")
    .slice(0, 32);
function check(a: Action, exact: unknown) {
  const r = a.exact!.safeParse(exact);
  if (r.success) return r.data as never;
  const i = r.error.issues[0]!;
  throw invalid(
    /^(Invalid|Too|Expected)/.test(i.message)
      ? `Check ${
          i.path
            .filter((p) => typeof p === "string")
            .join(" ")
            .replaceAll("_", " ") || "the values"
        }.`
      : i.message,
    r.error.issues.map((x) => ({ path: x.path.join("."), message: x.message })),
  );
}
const cardOf = (id: string, a: Action, exact: unknown, look: Look): ConfirmCard => ({
  kind: "confirm",
  id,
  title: look.title,
  level: look.level ?? a.level,
  action: look.action,
  facts: look.facts,
  table: look.table,
  warnings: look.warnings ?? [],
  fields: look.fields ?? [],
  fingerprint: fingerprint(a, exact, look),
  status: "proposed",
  result: null,
  form: look.form,
});
const columns = (card: ConfirmCard, exact: unknown, look: Look) => ({
  input: exact as object,
  card,
  level: card.level,
  fingerprint: card.fingerprint,
  draft_id: (exact as { draft_id?: string }).draft_id ?? null,
  entity_type: look.entity?.[0] ?? "",
  entity_id: look.entity?.[1] ?? "",
});
/** Puts one exact change in front of the person. Nothing else happens until it is confirmed. */
export async function propose(t: Talk, a: Action, raw: unknown, replaces?: string): Promise<ConfirmCard> {
  const exact = check(a, raw),
    look = await a.look!(t, exact),
    id = crypto.randomUUID(),
    card = cardOf(id, a, exact, look),
    values = columns(card, exact, look);
  await write(t.actor, async (tx) => {
    await base.insert(tx, "assistant_actions", {
      id,
      conversation_id: t.conversation,
      user_id: t.actor.userId!,
      action: a.name,
      status: "proposed",
      ...values,
    });
    await store.supersede(tx, t.conversation, {
      id,
      action: a.name,
      draft: values.draft_id,
      entity: look.entity ?? null,
      replaces: replaces ?? null,
    });
  });
  return card;
}
async function mine(actor: Actor, id: string): Promise<{ row: Row; a: Action; t: Talk }> {
  requireStaff(actor);
  const row = await read({ ...actor, system: true }, (tx) =>
      base.find(tx, "assistant_actions", { id, user_id: actor.userId }),
    ),
    a = row && actionOf(row.action);
  if (!row || !a?.act || !row.conversation_id) throw notFound("That card");
  if (!mayUse(actor, a)) throw forbidden();
  return { row, a, t: { actor, conversation: row.conversation_id, used: { input: 0, output: 0 } } };
}
const shown = (row: Row): ConfirmCard => ({
  ...(row.card as ConfirmCard),
  status: row.status as ConfirmCard["status"],
});
const open = (row: Row) => {
  if (row.status !== "proposed" && row.status !== "failed")
    throw conflict(
      { done: "This is already done.", running: "This is being done right now." }[row.status as "done"] ??
        "This card was replaced or cancelled.",
    );
};
/** Only the fields the card offered can be changed, and the result goes through the same checks as before. */
function merge(exact: unknown, fields: Field[], values: Record<string, unknown>) {
  const next = structuredClone(exact) as Record<string, unknown>,
    reach = (from: Record<string, unknown>, path: string[]) =>
      path.reduce<Record<string, unknown> | undefined>((o, k) => o?.[k] as Record<string, unknown> | undefined, from);
  for (const f of fields) {
    const path = f.name.split("."),
      last = path.pop()!,
      from = reach(values, path),
      to = reach(next, path);
    if (!from || !to || !(last in from)) continue;
    const v = from[last];
    if (f.type !== "rows") to[last] = v ?? (typeof to[last] === "string" ? "" : null);
    else if (Array.isArray(v) && v.length === f.rows?.length)
      // What a row stands for stays as it was; only its open columns are taken over.
      to[last] = f.rows.map((r, i) => ({
        ...(to[last] as object[])[i],
        ...r.fixed,
        ...Object.fromEntries(
          (f.columns ?? []).map((c) => [c.name, (v[i] as Record<string, unknown>)?.[c.name] ?? null]),
        ),
      }));
  }
  return next;
}
export async function edit(actor: Actor, id: string, values: Record<string, unknown>) {
  const { row, a, t } = await mine(actor, id);
  open(row);
  const exact = check(a, merge(row.input, (row.card as ConfirmCard).fields as Field[], values)),
    look = await a.look!(t, exact),
    card = cardOf(id, a, exact, look);
  await a.kept?.(t, exact);
  await write(actor, async (tx) => {
    open(await base.lock(tx, "assistant_actions", id, "That card"));
    await base.update(tx, "assistant_actions", id, { ...columns(card, exact, look), status: "proposed" });
  });
  return card;
}
export async function cancel(actor: Actor, id: string) {
  const { row } = await mine(actor, id);
  if (row.status === "cancelled") return shown(row);
  return write(actor, async (tx) => {
    open(await base.lock(tx, "assistant_actions", id, "That card"));
    return shown(await base.update(tx, "assistant_actions", id, { status: "cancelled", finished_at: new Date() }));
  });
}
/**
 * Does what the card says, once. The values must be the ones that were shown, and the record must still be as it was.
 * If it is not, the card comes back with the new facts and nothing is done.
 */
export async function confirm(actor: Actor, id: string, said: { fingerprint: string; sure: boolean }) {
  const { row, a, t } = await mine(actor, id);
  if (row.status === "done" || row.status === "running") return shown(row);
  open(row);
  if (said.fingerprint !== row.fingerprint)
    throw conflict("This card was changed in the meantime. Look at it again, then confirm.");
  if (row.level === "high" && !said.sure) throw new AppError(409, "sure", "Say that you are sure first.");
  const exact = check(a, row.input),
    look = await a.look!(t, exact),
    now = cardOf(id, a, exact, look);
  if (now.fingerprint !== row.fingerprint) {
    const card = {
      ...now,
      warnings: ["The record has changed since this card was made. Check it again.", ...now.warnings],
    };
    await write(actor, async (tx) => {
      open(await base.lock(tx, "assistant_actions", id, "That card"));
      await base.update(tx, "assistant_actions", id, { ...columns(card, exact, look), status: "proposed" });
    });
    return card;
  }
  const got = await write(actor, (tx) => store.claim(tx, id, said.fingerprint));
  // Somebody was faster: a second click, or the same card in another window.
  if (!got) return shown((await mine(actor, id)).row);
  try {
    const done = await a.act!(t, exact, id),
      { entity, data: _, ...result } = done;
    return await finish(actor, got, { ...now, status: "done", result }, entity);
  } catch (e) {
    const known = translate(e);
    if (!known) console.error(JSON.stringify({ job: "assistant", action: a.name, error: (e as Error).message }));
    return finish(
      actor,
      got,
      {
        ...now,
        status: "failed",
        result: {
          text:
            known?.message ?? "This stopped because of a problem on our side. Look at the record before you try again.",
          href: now.form,
          label: now.form && "Open the form",
        },
      },
      undefined,
      known?.code ?? "internal",
    );
  }
}
const finish = async (actor: Actor, row: Row, card: ConfirmCard, entity?: [string, string], problem = "") =>
  shown(
    await write(actor, (tx) =>
      base.update(tx, "assistant_actions", row.id, {
        card,
        status: card.status,
        error_category: problem,
        finished_at: new Date(),
        ...(entity ? { entity_type: entity[0], entity_id: entity[1] } : {}),
      }),
    ),
  );
