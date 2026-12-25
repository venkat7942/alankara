import { z } from "zod";

const batch = z.object({
  id: z.string(),
  kind: z.string(),
  label: z.string(),
  status: z.string(),
  done: z.number(),
  total: z.number(),
  doing: z.string(),
  error: z.string(),
  counts: z.record(z.string(), z.number()),
  created_at: z.string(),
  reset_at: z.string().nullable(),
});
export const demoAnswers = {
  "/demo": z.object({
    is_demo: z.boolean(),
    problem: z.string(),
    batches: z.array(batch),
    warehouses: z.array(z.object({ id: z.string(), name: z.string() })),
    categories: z.array(z.object({ slug: z.string(), name: z.string() })),
  }),
  "/demo/preview": z.object({
    counts: z.array(z.object({ label: z.string(), count: z.number() })),
    products: z.array(z.object({ name: z.string(), price_minor: z.number(), stock: z.number() })),
    notes: z.array(z.string()),
    units: z.number(),
  }),
  "/demo/batches": batch,
  "/demo/batches/:id": batch.extend({
    groups: z.array(
      z.object({
        table: z.string(),
        label: z.string(),
        rows: z.array(z.object({ id: z.string(), name: z.string(), path: z.string() })),
      }),
    ),
  }),
  "/demo/batches/:id/reset": z.object({
    removed: z.boolean(),
    in_the_way: z.array(z.object({ key: z.string(), name: z.string(), path: z.string(), can_go: z.boolean() })),
  }),
};
const run = z.object({
  id: z.string(),
  kind: z.string(),
  batch_id: z.string().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
});
const s = z.string();
/** What a scenario of the simulation keeps. A check keeps only `summary`. */
export const evidence = z.object({
  actor: s,
  before: s,
  steps: z.array(z.tuple([s, s, s])),
  workflow: s,
  tasks: s,
  stock: s,
  money: s,
  checks: z.array(z.object({ what: s, expected: s, actual: s, ok: z.boolean() })),
  links: z.array(z.object({ name: s, path: s })),
  seconds: z.number(),
  stopped: s,
});
export const readinessAnswers = {
  "/readiness": z.object({
    is_demo: z.boolean(),
    modules: z.array(s),
    runs: z.array(run.extend({ counts: z.record(s, z.number()) })),
    scenarios: z.array(z.object({ n: z.number(), title: s })),
  }),
  "/readiness/runs/:id": run.extend({
    progress: z.object({ status: s, done: z.number(), total: z.number() }).nullable(),
    results: z.array(
      z.object({
        check_key: s,
        module: s,
        title: s,
        severity: s,
        outcome: s,
        entity_type: s,
        entity_id: s,
        entity_name: s,
        message: s,
        resolution: s,
        role: s,
        fix_path: s,
        evidence: z.union([evidence, z.object({ summary: s })]),
      }),
    ),
  }),
};
