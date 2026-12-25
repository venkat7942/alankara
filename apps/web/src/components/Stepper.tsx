"use client";
import { useEffect, useRef } from "react";

export type StepState = "not_started" | "in_progress" | "completed" | "needs_attention" | "blocked" | "optional";
export type Step = { key: string; label: string; state: StepState; reason?: string };
const WORDS: Record<StepState, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  needs_attention: "Needs attention",
  blocked: "Blocked",
  optional: "Optional",
};
/** The steps of a long form. Every one can be opened, in any order. A blocked one says why when it is open. */
export default function Stepper({
  steps,
  at,
  go,
  label = "Steps",
}: {
  steps: Step[];
  at: string;
  go: (key: string) => void;
  label?: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  // On a phone the steps scroll sideways: keep the open one in view without moving the page.
  useEffect(() => {
    const now = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (list.current && now)
      list.current.scrollLeft =
        now.offsetLeft - list.current.offsetLeft - (list.current.clientWidth - now.clientWidth) / 2;
  }, [at]);
  return (
    <nav aria-label={label}>
      <ol className="stepper" ref={list}>
        {steps.map((s, i) => (
          <li key={s.key} className={s.state}>
            <button type="button" aria-current={s.key === at ? "step" : undefined} onClick={() => go(s.key)}>
              <i aria-hidden>{s.state === "completed" ? "✓" : s.state === "needs_attention" ? "!" : i + 1}</i>
              <span>{s.label}</span>
              <small>{WORDS[s.state]}</small>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
