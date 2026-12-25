"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import { send } from "@/client/send";
import { useConfirm } from "./ConfirmDialog";
import Stepper, { type Step } from "./Stepper";
import Upload from "./Upload";

type Saved = Answer<"/drafts/:id">;
export type Problem = { step: string; field: string; label: string; message: string; severity?: "blocker" | "warning" };
export type Part<D> = {
  data: D;
  set: (patch: Partial<D>) => void;
  /** What is wrong with a field, once its step was looked at. */
  errors: Record<string, string>;
  open: (step: string, field?: string) => void;
  files: ReactNode;
};
export type FormStep<D> = {
  key: string;
  label: string;
  optional?: boolean;
  body: (part: Part<D>) => ReactNode;
  /** What the review shows of this step. */
  facts: (data: D) => [string, ReactNode][];
};
type Props<D> = {
  kind: "quick_purchase" | "supplier" | "purchase_order" | "shipment";
  steps: FormStep<D>[];
  first: D;
  draft: Saved | null;
  heading: string;
  title: (data: D) => string;
  problems: (data: D) => Problem[];
  /** What the last button sends. */
  finish: {
    label: string;
    confirm?: (data: D) => { title: string; text?: string; action: string };
    method: "POST" | "PUT";
    path: string;
    body: (data: D) => object;
    go: (answer: { id: string }) => string;
  };
  back: [href: string, label: string];
  /** The step a server answer belongs to. */
  stepOf: (path: string) => string;
  fileKinds?: { value: string; label: string }[];
};
const REVIEW = "review";
/** One step on screen. It lives apart from the form, so its own small states start afresh with every step. */
const Body = <D,>({ step, part }: { step: FormStep<D>; part: Part<D> }) => step.body(part);
/** A long form in steps. It saves its own draft, so a refresh or a closed tab loses nothing, and makes the record only at the end. */
export default function DraftSteps<D extends object>({
  kind,
  steps,
  first,
  draft,
  heading,
  title,
  problems,
  finish,
  back,
  stepOf,
  fileKinds,
}: Props<D>) {
  const router = useRouter(),
    [ask, dialog] = useConfirm(),
    keys = [...steps.map((s) => s.key), REVIEW],
    stored = (draft?.data ?? {}) as { form?: D; seen?: string[] },
    [data, setData] = useState<D>({ ...first, ...stored.form }),
    [seen, setSeen] = useState<string[]>(stored.seen ?? []),
    [at, setAt] = useState(keys[Math.min((draft?.step ?? 1) - 1, keys.length - 1)]!),
    [field, setField] = useState(""),
    [reviewed, setReviewed] = useState((stored.seen ?? []).includes(REVIEW)),
    [state, setState] = useState<"new" | "saved" | "waiting" | "saving" | "failed">(draft ? "saved" : "new"),
    [trouble, setTrouble] = useState(""),
    [refused, setRefused] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [files, setFiles] = useState(draft?.documents ?? []),
    [id, setId] = useState(draft?.id ?? ""),
    heading2 = useRef<HTMLHeadingElement>(null),
    moved = useRef(false),
    now = useRef({ data, seen, at, id, dirty: false }),
    running = useRef<Promise<boolean>>(Promise.resolve(true)),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const write = useCallback(
    async (always = false): Promise<boolean> => {
      const x = now.current;
      if (!x.dirty && !(always && !x.id)) return true;
      x.dirty = false;
      setState("saving");
      const body = { title: title(x.data), data: { form: x.data, seen: x.seen } };
      if (!x.id) {
        const made = await send<{ id: string }>("POST", "/drafts", { kind, ...body });
        if (!made.ok) {
          x.dirty = true;
          setState("failed");
          setTrouble(made.message);
          return false;
        }
        x.id = made.data.id;
        setId(made.data.id);
        const q = new URLSearchParams(location.search);
        q.set("draft", made.data.id);
        window.history.replaceState(null, "", `?${q}`);
      }
      const r = await send("PUT", `/drafts/${x.id}`, { ...body, step: keys.indexOf(x.at) + 1 });
      if (!r.ok) x.dirty = true;
      setTrouble(r.ok ? "" : r.message);
      setState(r.ok ? (x.dirty ? "waiting" : "saved") : "failed");
      return r.ok;
    },
    // The steps of a form never change while it is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind],
  );
  /** One save after the other, so an older one never lands last. */
  const save = useCallback(
    (always = false) => {
      clearTimeout(timer.current);
      return (running.current = running.current.then(() => write(always)));
    },
    [write],
  );
  function touch(patch: Partial<typeof now.current>) {
    Object.assign(now.current, patch, { dirty: true });
    setState("waiting");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 700);
  }
  function set(patch: Partial<D>) {
    const next = { ...now.current.data, ...patch };
    setData(next);
    setRefused({});
    touch({ data: next });
  }
  function open(step: string, to = "") {
    const visited = [...new Set([...now.current.seen, now.current.at])];
    setSeen(visited);
    if (at === REVIEW || step === REVIEW) setReviewed(true);
    moved.current = true;
    setAt(step);
    setField(to);
    if (now.current.id || now.current.dirty) {
      touch({ seen: step === REVIEW ? [...new Set([...visited, REVIEW])] : visited, at: step });
      void save();
    } else Object.assign(now.current, { seen: visited, at: step });
    const q = new URLSearchParams(location.search);
    q.set("step", step);
    window.history.pushState(null, "", `?${q}`);
  }
  useEffect(() => {
    // A refresh opens the step in the address. The browser's own Back button moves between steps too.
    const follow = () => {
      const step = new URLSearchParams(location.search).get("step") ?? "";
      if (keys.includes(step)) {
        now.current.at = step;
        setAt(step);
        setField("");
      }
    };
    follow();
    const x = now.current;
    const leave = (e: BeforeUnloadEvent) => x.dirty && e.preventDefault(),
      press = (e: KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          void save(true);
        }
      };
    window.addEventListener("popstate", follow);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("keydown", press);
    return () => {
      window.removeEventListener("popstate", follow);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("keydown", press);
      if (x.dirty) void save();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save]);
  // "Fix now" lands on the very field. A plain change of step lands on its title.
  useEffect(() => {
    const target = field && document.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`);
    if (target) {
      target.scrollIntoView({ block: "center" });
      target.focus();
    } else if (moved.current) heading2.current?.focus();
  }, [at, field]);

  const found = problems(data),
    blockers = found.filter((p) => p.severity !== "warning"),
    state_of = (s: FormStep<D>): Step => {
      const mine = blockers.filter((p) => p.step === s.key),
        visited = seen.includes(s.key),
        filled = s.facts(data).some(([, v]) => v);
      if (Object.keys(refused).some((p) => stepOf(p) === s.key) || (mine.length && visited))
        return { ...s, state: "needs_attention" };
      if (mine.length) return { ...s, state: s.key === at || filled ? "in_progress" : "not_started" };
      if (s.optional && !filled) return { ...s, state: "optional" };
      return { ...s, state: visited || draft || filled ? "completed" : s.key === at ? "in_progress" : "not_started" };
    },
    all: Step[] = [
      ...steps.map(state_of),
      { key: REVIEW, label: "Review", state: blockers.length ? "not_started" : "in_progress" },
    ],
    n = keys.indexOf(at),
    here = steps.find((s) => s.key === at),
    errors = {
      ...(seen.includes(at)
        ? Object.fromEntries(found.filter((p) => p.step === at).map((p) => [p.field, p.message]))
        : {}),
      ...refused,
    };
  async function reload() {
    const r = await send<Saved>("GET", `/drafts/${now.current.id}`);
    if (r.ok) setFiles(r.data.documents);
  }
  const part: Part<D> = {
    data,
    set,
    errors,
    open,
    files: fileKinds && (
      <div className="stack tight">
        {files.length > 0 && (
          <ul className="log">
            {files.map((f) => (
              <li key={f.id} className="row">
                <a href={`/api/v1/documents/${f.id}`} target="_blank" rel="noopener">
                  {f.filename}
                </a>
                <button
                  type="button"
                  className="link"
                  onClick={async () => {
                    const r = await send("DELETE", `/documents/${f.id}`);
                    if (r.ok) await reload();
                    else setTrouble(r.message);
                  }}
                >
                  Remove<span className="unseen"> {f.filename}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {id ? (
          <Upload ownerType="draft" ownerId={id} kinds={fileKinds} done={reload} />
        ) : (
          <div>
            <button type="button" className="btn plain" onClick={() => void save(true)}>
              Add a file
            </button>
          </div>
        )}
      </div>
    ),
  };
  async function done() {
    if (blockers.length || busy) return;
    const question = finish.confirm?.(data);
    if (question && !(await ask(question))) return;
    setBusy(true);
    setTrouble("");
    if (!(await save(true))) return setBusy(false);
    const draft_id = now.current.id,
      r = await send<{ id: string }>(finish.method, finish.path, { ...finish.body(data), draft_id });
    if (!r.ok) {
      setBusy(false);
      setRefused(
        Object.fromEntries(
          r.problems.map((p) => [p.path, /^(Invalid|Too|Expected)/.test(p.message) ? "Check this value." : p.message]),
        ),
      );
      return setTrouble(r.message);
    }
    // A change to an existing record has no use for its draft any more.
    if (finish.method === "PUT") await send("DELETE", `/drafts/${draft_id}`);
    router.push(finish.go(r.data));
    router.refresh();
  }
  async function discard() {
    if (now.current.id || now.current.dirty) {
      if (
        !(await ask({
          title: "Throw this away?",
          text: files.length
            ? "What you typed and the files you added here are deleted."
            : "What you typed here is deleted.",
          action: "Throw away",
          keep: "Keep it",
          danger: true,
        }))
      )
        return;
      clearTimeout(timer.current);
      now.current.dirty = false;
      await running.current;
      if (now.current.id) {
        const r = await send("DELETE", `/drafts/${now.current.id}`);
        if (!r.ok) return setTrouble(r.message);
      }
    }
    router.push(back[0]);
    router.refresh();
  }
  const list = [
    ...Object.entries(refused).map(([path, message]): Problem => ({
      step: stepOf(path),
      field: path,
      label: steps.find((s) => s.key === stepOf(path))?.label ?? "",
      message,
    })),
    ...found,
  ];
  return (
    <div className="stack wide">
      <header className="stack tight">
        <nav aria-label="Breadcrumb" className="crumbs">
          <Link href={back[0]}>{back[1]}</Link>
        </nav>
        <div className="row between">
          <h1>{heading}</h1>
          <span className={state === "failed" ? "error" : "soft"} role="status">
            {
              { new: "", saved: "All changes saved", waiting: "Not saved yet", saving: "Saving", failed: "Not saved" }[
                state
              ]
            }
          </span>
        </div>
      </header>
      <Stepper steps={all} at={at} go={(k) => open(k)} label={`Steps: ${heading}`} />
      <section className="stack" aria-labelledby="step">
        <h2 id="step" tabIndex={-1} ref={heading2}>
          {here?.label ?? "Review"}
        </h2>
        {here ? (
          <Body key={here.key} step={here} part={part} />
        ) : (
          <div className="stack wide">
            {list.length ? (
              <ul className="checks" aria-label="Checklist">
                {list.map((p) => (
                  <li key={p.step + p.field} className={p.severity ?? "blocker"}>
                    <div>
                      <b>{p.label}</b>{" "}
                      <span className="pill">{p.severity === "warning" ? "Worth a look" : "Needed"}</span>
                      <br />
                      {p.message}
                    </div>
                    <button type="button" className="btn plain" onClick={() => open(p.step, p.field)}>
                      {p.severity === "warning" ? "Change" : "Fix now"}
                      <span className="unseen"> {p.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="good">Everything needed is filled in.</p>
            )}
            {steps.map((s) => {
              const facts = s.facts(data).filter(([, v]) => v);
              return (
                <section key={s.key} className="group">
                  <div className="row between">
                    <h3>{s.label}</h3>
                    <button type="button" className="btn plain" onClick={() => open(s.key)}>
                      Edit<span className="unseen"> {s.label}</span>
                    </button>
                  </div>
                  {facts.length ? (
                    <dl className="facts">
                      {facts.map(([k, v], i) => (
                        <div key={i}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="soft">Nothing here.</p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </section>
      {trouble && (
        <p className="error" role="alert">
          {trouble}{" "}
          {state === "failed" && (
            <button type="button" className="link" onClick={() => void save(true)}>
              Try again
            </button>
          )}
        </p>
      )}
      <footer className="stepbar">
        <div className="row">
          <button type="button" className="btn plain" disabled={n === 0} onClick={() => open(keys[n - 1]!)}>
            Previous
          </button>
          {at !== REVIEW && (
            <button type="button" className={`btn ${reviewed ? "plain" : ""}`} onClick={() => open(keys[n + 1]!)}>
              Next
            </button>
          )}
          {reviewed && at !== REVIEW && (
            <button type="button" className="btn" onClick={() => open(REVIEW)}>
              Save & Return to Review
            </button>
          )}
          {at === REVIEW && (
            <button
              type="button"
              className="btn"
              disabled={busy || blockers.length > 0}
              aria-describedby={blockers.length ? "why" : undefined}
              onClick={() => void done()}
            >
              {busy ? "Working" : finish.label}
            </button>
          )}
        </div>
        {at === REVIEW && blockers.length > 0 && (
          <p id="why" className="soft">
            {blockers.length === 1 ? "1 thing is" : `${blockers.length} things are`} missing above.
          </p>
        )}
        <div className="row">
          <button type="button" className="btn plain" onClick={() => void discard()}>
            Cancel
          </button>
          <button type="button" className="btn plain" onClick={() => void save(true)}>
            Save draft
          </button>
          <button
            type="button"
            className="btn plain"
            onClick={async () => {
              if (await save(true)) {
                router.push(back[0]);
                router.refresh();
              }
            }}
          >
            Save & Exit
          </button>
        </div>
      </footer>
      {dialog}
    </div>
  );
}
