import { removeFiles, removePublic } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import { ask, write, type Tx } from "@/repositories/db";
import * as repo from "@/repositories/demo";
import { conflict, notFound } from "@/utilities/errors";
import type { DemoOptions } from "@/validators/demo";
import type { Actor } from "@alankara/shared/types/actor";
import { audit, business, requireRole } from "../common";
import { copies } from "../pictures";
import { SAMPLES } from "./catalog";
import { allowed, carryOn, plan, preview, WHAT } from "./generate";

/** Seconds of work in one request. The page asks again until the batch is ready. */
const SLICE = 15;
const shown = (b: repo.Batch) => ({
  id: b.id,
  kind: b.kind,
  label: b.label,
  status: b.status,
  done: b.done,
  total: b.total,
  doing: b.kind === "catalog" && b.done < b.total ? WHAT[plan(b.options as DemoOptions)[b.done]!.do] : "",
  error: b.error,
  counts: b.counts,
  created_at: b.created_at,
  reset_at: b.reset_at,
});
const batchOf = async (id: string) => {
  const b = await ask((tx) => base.find(tx, "demo_batches", { id }));
  if (!b) throw notFound("That sample data");
  return b;
};
export async function overview() {
  const { is_demo, batches, warehouses, categories } = await ask(async (tx) => ({
    is_demo: (await business(tx)).is_demo,
    batches: await base.list(tx, "demo_batches", {}, "created_at", true),
    warehouses: await base.list(tx, "warehouses", {}, "name"),
    categories: await base.list(tx, "categories", { slug: [...new Set(SAMPLES.map((p) => p.category))] }, "name"),
  }));
  const problem = await allowed().then(
    () => "",
    (e: Error) => e.message,
  );
  return {
    is_demo,
    problem,
    batches: batches.map(shown),
    warehouses: warehouses.map((w) => ({ id: w.id, name: w.name })),
    categories: categories.map((c) => ({ slug: c.slug, name: c.name })),
  };
}
export async function look(o: DemoOptions) {
  await allowed();
  return preview(o);
}
/** The page chooses the id, so pressing the button twice makes one batch. */
export async function start(actor: Actor, id: string, options: DemoOptions) {
  requireRole(actor);
  await allowed();
  const units = plan(options);
  await write(actor, async (tx) => {
    await base.advisoryLock(tx, "sample data");
    if (await base.find(tx, "demo_batches", { id })) return;
    const [busy] = await base.list(tx, "demo_batches", { kind: "catalog", status: ["running", "failed", "ready"] });
    if (busy)
      throw conflict(
        busy.status === "ready"
          ? "There is sample data already. Remove it first, then make a new set."
          : "Another set is not finished. Continue it or remove it first.",
      );
    await base.insert(tx, "demo_batches", {
      id,
      label: "Sample catalog and orders",
      options,
      total: units.length,
      created_by: actor.userId,
    });
    await audit(tx, actor, "demo.started", "demo_batch", id, { options });
  });
  return shown(await batchOf(id));
}
export async function carry(actor: Actor, id: string, seconds = SLICE) {
  requireRole(actor);
  await allowed();
  const mine = await write(actor, (tx) => repo.claim(tx, id));
  if (mine) await carryOn(actor, mine, seconds);
  return shown(await batchOf(id));
}
export async function records(id: string) {
  const b = await batchOf(id);
  return { ...shown(b), groups: await ask((tx) => repo.records(tx, id)) };
}
/** Records that are not part of the batch but need one that is, such as an order you placed for a sample product. */
async function inTheWay(tx: Tx, id: string, also: string[]) {
  const found = await repo.blockers(tx, id, also);
  const all = await Promise.all(
    found.map(async (f) => ({
      key: `${f.table_name}:${f.record_id}`,
      ...(await repo.named(tx, f.table_name, f.record_id)),
    })),
  );
  // The reservation of your order is only a part of it. When the order goes, that goes too.
  const records = all.filter((x) => x.own);
  return records.length ? records : all.slice(0, 1);
}
class Blocked extends Error {
  constructor(readonly records: Awaited<ReturnType<typeof inTheWay>>) {
    super("Something is in the way");
  }
}
/**
 * Removes the records this batch made and nothing else. When a record of yours leans on one of them, nothing is removed
 * and the answer names it. You can then choose to remove that record too.
 */
export async function reset(actor: Actor, id: string, also: string[]) {
  requireRole(actor);
  await allowed();
  const b = await batchOf(id);
  if (b.status === "reset") return { removed: true, in_the_way: [] };
  if (b.locked_until && b.locked_until > new Date())
    throw conflict("The sample data is still being made. Wait a moment, then try again.");
  // The check adds your records to the batch, so it is undone together with the removal when something is in the way.
  const files = await write(actor, async (tx) => {
    const way = await inTheWay(tx, id, also);
    if (way.length) throw new Blocked(way);
    const kept = await repo.files(tx, id);
    await repo.remove(tx, id);
    await base.update(tx, "demo_batches", id, { status: "reset", reset_at: new Date(), locked_until: null, state: {} });
    await audit(tx, actor, "demo.removed", "demo_batch", id, { counts: b.counts, also });
    return kept;
  }).catch((e: unknown) => {
    if (e instanceof Blocked) return e;
    throw e;
  });
  if (files instanceof Blocked) return { removed: false, in_the_way: files.records };
  await removeFiles(files.files);
  await removePublic(files.pictures.flatMap(copies));
  return { removed: true, in_the_way: [] };
}
