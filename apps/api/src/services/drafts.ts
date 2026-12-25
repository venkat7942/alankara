import * as base from "@/repositories/base";
import { write, read, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { conflict, notFound } from "@/utilities/errors";
import { deleteDocument } from "./admin";
import { requireRole } from "./common";

export type DraftKind = "quick_purchase" | "supplier" | "purchase_order" | "shipment";
/** Unfinished step forms. Each person sees only their own. Saving a draft never makes a record. */
async function mine(tx: Tx, actor: Actor, id: string) {
  const d = await base.lock(tx, "drafts", id, "Draft");
  if (d.user_id !== actor.userId) throw notFound("Draft");
  return d;
}
export const list = (actor: Actor) => {
  requireRole(actor, "procurement", "warehouse");
  return read(actor, (tx) =>
    base.list(tx, "drafts", { user_id: actor.userId, result_id: null }, "updated_at", true, 50),
  );
};
export const get = (actor: Actor, id: string) => {
  requireRole(actor, "procurement", "warehouse");
  return read({ ...actor, system: true }, async (tx) => {
    const d = await base.find(tx, "drafts", { id });
    if (!d || d.user_id !== actor.userId) throw notFound("Draft");
    return {
      ...d,
      documents: (
        await base.list(tx, "documents", { owner_type: "draft", owner_id: id, uploaded: true }, "created_at")
      ).map((x) => ({ ...x, url: null })),
    };
  });
};
export function start(actor: Actor, input: { kind: DraftKind; title: string; data: Record<string, unknown> }) {
  requireRole(actor, "procurement", "warehouse");
  return write(actor, (tx) => base.insert(tx, "drafts", { ...input, user_id: actor.userId! }));
}
export function save(actor: Actor, id: string, input: { title: string; step: number; data: Record<string, unknown> }) {
  requireRole(actor, "procurement", "warehouse");
  return write(actor, async (tx) => {
    const d = await mine(tx, actor, id);
    if (d.result_id) throw conflict("This was already finished. Open the record to change it.");
    return base.update(tx, "drafts", id, { ...input, updated_at: new Date() });
  });
}
export async function drop(actor: Actor, id: string) {
  const { documents, result_id } = await get(actor, id);
  if (!result_id) for (const f of documents) await deleteDocument(actor, f.id);
  return write(actor, async (tx) => {
    const d = await mine(tx, actor, id);
    if (d.result_id) throw conflict("This was already finished, so there is nothing to throw away.");
    await base.remove(tx, "drafts", id);
    return { id };
  });
}
/** The record a draft already became, so pressing the last button twice makes one record. */
export async function madeFrom(tx: Tx, actor: Actor, draftId: string | null | undefined) {
  return draftId ? (await mine(tx, actor, draftId)).result_id : null;
}
export async function finish(tx: Tx, draftId: string | null | undefined, resultId: string) {
  if (draftId) await base.update(tx, "drafts", draftId, { result_id: resultId, updated_at: new Date() });
}
