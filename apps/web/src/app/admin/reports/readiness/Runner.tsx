"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import { send } from "@/client/send";
import { useTurns } from "@/client/turns";
import Progress from "@/components/Progress";

type Run = Answer<"/readiness/runs/:id">;
const BUTTONS = [
  ["all", "Run readiness check"],
  ["website", "Check website"],
  ["inventory", "Check inventory"],
  ["orders", "Check orders"],
  ["finance", "Check finance"],
] as const;
function useCheck() {
  const router = useRouter(),
    [busy, setBusy] = useState(""),
    [problem, setProblem] = useState("");
  async function check(kind: string) {
    setBusy(kind);
    setProblem("");
    const r = await send<Run>("POST", "/readiness/runs", { kind });
    setBusy("");
    if (!r.ok) return setProblem(r.message);
    router.replace(`/admin/reports/readiness?run=${r.data.id}`, { scroll: false });
    router.refresh();
  }
  return { busy, problem, check };
}
export function Runner({
  practice,
  scenarios,
  unfinished,
}: {
  practice: boolean;
  scenarios: Answer<"/readiness">["scenarios"];
  unfinished: string | null;
}) {
  const router = useRouter(),
    { busy, problem, check } = useCheck(),
    { turn, problem: stopped, run } = useTurns(),
    [chosen, setChosen] = useState<number[]>([]);
  async function simulate(id: string, first: boolean) {
    await run<Run>(
      first ? { path: "/readiness/simulations", body: { id, scenarios: chosen } } : null,
      `/readiness/simulations/${id}/continue`,
      (r) => ({ ...r.progress! }),
    );
    router.replace(`/admin/reports/readiness?run=${id}`, { scroll: false });
    router.refresh();
  }
  return (
    <div className="stack">
      <div className="row">
        {BUTTONS.map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className={`btn ${kind === "all" ? "" : "plain"}`}
            disabled={!!busy || !!turn}
            onClick={() => check(kind)}
          >
            {busy === kind ? "Checking" : label}
          </button>
        ))}
      </div>
      {practice ? (
        <div className="group">
          <h2>Business simulation</h2>
          <p className="soft">
            Plays real situations with sample records of its own. No email, payment or label leaves this shop.
          </p>
          <details>
            <summary>Choose situations ({chosen.length || "all"})</summary>
            <div className="stack tight">
              {scenarios.map((s) => (
                <label key={s.n} className="check">
                  <input
                    type="checkbox"
                    checked={chosen.includes(s.n)}
                    onChange={() =>
                      setChosen(chosen.includes(s.n) ? chosen.filter((n) => n !== s.n) : [...chosen, s.n])
                    }
                  />
                  {s.title}
                </label>
              ))}
            </div>
          </details>
          <div className="row">
            <button
              type="button"
              className="btn plain"
              disabled={!!busy || !!turn}
              onClick={() => simulate(crypto.randomUUID(), true)}
            >
              Run business simulation
            </button>
            {unfinished && !turn && (
              <button type="button" className="btn plain" disabled={!!busy} onClick={() => simulate(unfinished, false)}>
                Continue the last simulation
              </button>
            )}
          </div>
          {turn && <Progress turn={turn} what="Playing situations" />}
        </div>
      ) : (
        <p className="soft">The business simulation runs only in a practice shop, never next to real records.</p>
      )}
      {(problem || stopped) && (
        <p className="error" role="alert">
          {problem || stopped}
        </p>
      )}
    </div>
  );
}
export function Again({ kind, title }: { kind: string; title: string }) {
  const { busy, problem, check } = useCheck();
  return (
    <>
      <button
        type="button"
        className="link"
        disabled={!!busy}
        aria-label={`Check again: ${title}`}
        onClick={() => check(kind)}
      >
        {busy ? "Checking" : "Check again"}
      </button>
      {problem && <span className="error">{problem}</span>}
    </>
  );
}
const COLUMNS = [
  "module",
  "title",
  "outcome",
  "severity",
  "entity_type",
  "entity_name",
  "message",
  "resolution",
  "role",
] as const;
/** A sheet program runs a cell that starts with one of these signs, so it is written as text. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
export function Export({ run }: { run: Run }) {
  return (
    <button
      type="button"
      className="btn plain"
      onClick={() => {
        const text = [COLUMNS.map(cell), ...run.results.map((r) => COLUMNS.map((c) => cell(r[c])))].join("\r\n"),
          a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv" }));
        a.download = `readiness-${run.kind}-${run.started_at.slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
      }}
    >
      Export results
    </button>
  );
}
