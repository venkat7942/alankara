import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import type { evidence } from "@alankara/shared/dto/demo";
import type { z } from "zod";
import { Facts, Head, one, Section, Table, time, words, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { Again, Export, Runner } from "./Runner";
export const metadata = { title: "Business readiness" };
type Run = Answer<"/readiness/runs/:id">;
type Result = Run["results"][number];
const KIND: Record<string, string> = {
  all: "Everything",
  website: "Website",
  inventory: "Inventory",
  orders: "Orders",
  finance: "Finance",
  simulation: "Business simulation",
};
const OUTCOME: [string, string][] = [
  ["failed", "failed"],
  ["blocked", "blocked"],
  ["not_tested", "not tested"],
  ["passed", "passed"],
];
const SEVERITY: Record<string, string> = { blocker: "Must be fixed", warning: "Should be fixed", info: "Good to know" };
const failing = (r: Run) => new Set(r.results.filter((x) => x.outcome === "failed").map((x) => x.check_key));

export default async function Readiness({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const d = await api.get("/readiness"),
    asked = one(await searchParams, "run"),
    // A half finished simulation is continued with its button and is not shown as a result.
    shown = d.runs.find((r) => r.id === asked) ?? d.runs[0],
    run = shown && (await api.get("/readiness/runs/:id", { id: shown.id })),
    before = shown && d.runs.find((r) => r.kind === shown.kind && r.finished_at && r.started_at < shown.started_at),
    earlier = before && (await api.get("/readiness/runs/:id", { id: before.id }));
  const checks = run ? group(run.results) : [],
    now = run && failing(run),
    old = earlier && failing(earlier);
  return (
    <div className="stack wide">
      <Head title="Business readiness" />
      <p className="soft">
        Checks the real records of this shop and changes nothing. A check that cannot be made here says so, and never
        counts as passed.
      </p>
      <Runner
        practice={d.is_demo}
        scenarios={d.scenarios}
        unfinished={d.runs.find((r) => r.kind === "simulation" && !r.finished_at)?.id ?? null}
      />
      {run && shown && (
        <Section title={`${KIND[run.kind]}, ${time(run.started_at)}`}>
          <div className="stats">
            {OUTCOME.map(([k, label]) => (
              <div key={k} className={k === "failed" && shown.counts[k] ? "alert" : ""}>
                <b>{shown.counts[k] ?? 0}</b>
                {label}
              </div>
            ))}
          </div>
          {now && old && before && (
            <p>
              Compared with {time(before.started_at)}: {[...old].filter((k) => !now.has(k)).length} fixed,{" "}
              {[...now].filter((k) => !old.has(k)).length} new.
            </p>
          )}
          <div className="row">
            <Export run={run} />
            {run.batch_id && (
              <Link href={`/admin/settings/demo?batch=${run.batch_id}#records`}>View or remove its records</Link>
            )}
          </div>
          {run.kind === "simulation" ? (
            <Scenarios results={run.results} />
          ) : (
            d.modules
              .map((m) => ({ m, own: checks.filter((c) => c[0]!.module === m) }))
              .filter((x) => x.own.length)
              .map(({ m, own }) => (
                <section key={m} className="stack tight">
                  <h3>{m}</h3>
                  <ul className="check-list">
                    {own.map((rows) => (
                      <Check key={rows[0]!.check_key} rows={rows} kind={run.kind} />
                    ))}
                  </ul>
                </section>
              ))
          )}
        </Section>
      )}
      <Section title="Earlier results">
        <Table
          rows={d.runs}
          id={(r) => r.id}
          empty="Nothing was checked yet."
          columns={[
            {
              label: "When",
              cell: (r) => <Link href={`/admin/reports/readiness?run=${r.id}`}>{time(r.started_at)}</Link>,
            },
            { label: "What", cell: (r) => KIND[r.kind] },
            ...OUTCOME.map(([k, label]) => ({
              label: words(label),
              right: true,
              cell: (r: (typeof d.runs)[number]) => r.counts[k] ?? 0,
            })),
            { label: "State", cell: (r) => (r.finished_at ? "Complete" : "Not finished") },
          ]}
        />
      </Section>
    </div>
  );
}
function group(results: Result[]) {
  const by = new Map<string, Result[]>();
  for (const r of results) by.set(r.check_key, [...(by.get(r.check_key) ?? []), r]);
  return [...by.values()];
}
const Mark = ({ outcome }: { outcome: string }) => (
  <span className={outcome === "passed" ? "good" : outcome === "failed" ? "error" : "strong"}>{words(outcome)}</span>
);
function Check({ rows, kind }: { rows: Result[]; kind: string }) {
  const c = rows[0]!,
    bad = c.outcome === "failed" || c.outcome === "blocked",
    named = rows.filter((r) => r.entity_name);
  return (
    <li>
      <span className="row between">
        <span className="strong">{c.title}</span>
        <Mark outcome={c.outcome} />
      </span>
      <span>{"summary" in c.evidence ? c.evidence.summary : c.message}</span>
      {bad && (
        <>
          <span className="soft">
            {SEVERITY[c.severity]}, by {c.role}. {c.resolution}
          </span>
          {named.length > 0 && (
            <details open={named.length < 4}>
              <summary>
                {named.length} {named.length === 1 ? "record" : "records"}
              </summary>
              <ul>
                {named.map((r) => (
                  <li key={r.entity_type + r.entity_id + r.entity_name}>
                    <Link href={r.fix_path}>{r.entity_name}</Link>: {r.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <span className="row">
            <Link href={c.fix_path} aria-label={`Fix now: ${c.title}`}>
              Fix now
            </Link>
            <Again kind={kind} title={c.title} />
          </span>
        </>
      )}
    </li>
  );
}
function Scenarios({ results }: { results: Result[] }) {
  return (
    <>
      <p className="soft">
        Each situation was played by the server, with the same steps as the buttons, and compared with the saved
        records. The browser tests check the screens themselves.
      </p>
      <ul className="check-list">
        {results.map((r) => {
          const e = r.evidence as z.output<typeof evidence>;
          return (
            <li key={r.check_key}>
              <span className="row between">
                <span className="strong">{r.title}</span>
                <Mark outcome={r.outcome} />
              </span>
              <span>{r.message}</span>
              <details open={r.outcome === "failed"}>
                <summary>
                  Steps and proof<span className="sr"> of {r.title}</span>
                </summary>
                <div className="stack">
                  <Facts
                    items={[
                      ["Who", e.actor],
                      ["Before", e.before],
                      ["Workflow", e.workflow],
                      ["Tasks", e.tasks],
                      ["Stock", e.stock],
                      ["Money", e.money],
                      ["Time taken", `${e.seconds} seconds`],
                    ]}
                  />
                  <Table
                    rows={e.steps.map((s, i) => ({ s, i }))}
                    id={(x) => String(x.i)}
                    empty="No steps."
                    columns={[
                      { label: "Screen", cell: (x) => x.s[0] },
                      { label: "Button", cell: (x) => x.s[1] },
                      { label: "Filled in", cell: (x) => x.s[2] },
                    ]}
                  />
                  <Table
                    rows={e.checks.map((c, i) => ({ ...c, i }))}
                    id={(c) => String(c.i)}
                    empty="It stopped before the first check."
                    columns={[
                      { label: "Checked", cell: (c) => c.what },
                      { label: "Expected", cell: (c) => c.expected },
                      { label: "Found", cell: (c) => c.actual },
                      { label: "Result", cell: (c) => <Mark outcome={c.ok ? "passed" : "failed"} /> },
                    ]}
                  />
                  {e.links.length > 0 && (
                    <p className="row">
                      {e.links.map((l) => (
                        <Link key={l.path + l.name} href={l.path}>
                          {l.name}
                        </Link>
                      ))}
                    </p>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
