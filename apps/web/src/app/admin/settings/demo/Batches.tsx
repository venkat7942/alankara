"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import type { demoAnswers } from "@alankara/shared/dto/demo";
import type { z } from "zod";
import { send } from "@/client/send";
import { useTurns, type Turn } from "@/client/turns";
import { useConfirm } from "@/components/ConfirmDialog";
import Progress from "@/components/Progress";
import { Table, time } from "@/components/ui";

type Batch = Answer<"/demo">["batches"][number];
type Reset = z.output<(typeof demoAnswers)["/demo/batches/:id/reset"]>;
const SAYS: Record<string, string> = { running: "Not finished", failed: "Stopped by a problem", ready: "Complete" };
/** The sets that were made. Removing one never touches a record of your own unless you say so. */
export default function Batches({ rows, open }: { rows: Batch[]; open: string }) {
  const router = useRouter(),
    [ask, dialog] = useConfirm(),
    { turn, problem, setProblem, run } = useTurns(),
    [busy, setBusy] = useState(false),
    [stuck, setStuck] = useState<{ batch: Batch; list: Reset["in_the_way"]; also: string[] } | null>(null);
  async function remove(batch: Batch, also: string[]) {
    setBusy(true);
    setProblem("");
    const r = await send<Reset>("POST", `/demo/batches/${batch.id}/reset`, { with: also });
    setBusy(false);
    if (!r.ok) return setProblem(r.message);
    setStuck(r.data.removed ? null : { batch, list: r.data.in_the_way, also });
    if (r.data.removed) router.replace("/admin/settings/demo", { scroll: false });
    router.refresh();
  }
  async function start(batch: Batch) {
    const yes = await ask({
      title: `Remove ${batch.label}?`,
      text: "Every record of this set goes, with its pictures and history. Your own records stay.",
      action: "Remove sample data",
      danger: true,
    });
    if (yes) await remove(batch, []);
  }
  return (
    <div className="stack">
      <Table
        rows={rows}
        id={(b) => b.id}
        empty="None yet."
        columns={[
          { label: "Set", cell: (b) => b.label },
          { label: "Made", cell: (b) => time(b.created_at) },
          {
            label: "State",
            cell: (b) => (b.status === "ready" ? SAYS.ready : `${SAYS[b.status] ?? b.status}, ${b.done} of ${b.total}`),
          },
          {
            label: "Actions",
            cell: (b) => (
              <span className="row">
                {b.kind === "catalog" && b.status !== "ready" && (
                  <button
                    type="button"
                    className="btn plain"
                    disabled={!!turn || busy}
                    onClick={() =>
                      run<Turn>(null, `/demo/batches/${b.id}/continue`, (t) => t).then(() => router.refresh())
                    }
                  >
                    Continue
                  </button>
                )}
                {b.id !== open && (
                  <Link href={`/admin/settings/demo?batch=${b.id}#records`} aria-label={`View records of ${b.label}`}>
                    View records
                  </Link>
                )}
                <button
                  type="button"
                  className="btn danger"
                  disabled={!!turn || busy}
                  aria-label={`Remove ${b.label}`}
                  onClick={() => start(b)}
                >
                  Remove
                </button>
              </span>
            ),
          },
        ]}
      />
      {turn && <Progress turn={turn} what="Making sample data" />}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {stuck && (
        <div className="group" role="alert">
          <h3>Nothing was removed</h3>
          <p>These records are your own, and they need a sample record from {stuck.batch.label}.</p>
          <ul>
            {stuck.list.map((x) => (
              <li key={x.key}>
                {x.path ? <Link href={x.path}>{x.name}</Link> : x.name}
                {!x.can_go && " (this one always stays, so change it first)"}
              </li>
            ))}
          </ul>
          {stuck.list.every((x) => x.can_go) ? (
            <div className="row">
              <button type="button" className="btn plain" onClick={() => setStuck(null)}>
                Keep everything
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => remove(stuck.batch, [...stuck.also, ...stuck.list.map((x) => x.key)])}
              >
                Remove these as well
              </button>
            </div>
          ) : (
            <p>Take the sample records out of them, then remove the set again.</p>
          )}
        </div>
      )}
      {dialog}
    </div>
  );
}
