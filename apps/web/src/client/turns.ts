"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { send } from "./send";

export type Turn = { status: string; done: number; total: number; doing?: string; error?: string };
/** Long work goes in turns of some seconds. Each answer says how far it is, and leaving the page only pauses it. */
export function useTurns() {
  const router = useRouter(),
    [turn, setTurn] = useState<Turn | null>(null),
    [problem, setProblem] = useState(""),
    here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  async function run<T>(first: { path: string; body?: unknown } | null, next: string, read: (answer: T) => Turn) {
    setProblem("");
    setTurn({ status: "running", done: 0, total: 0 });
    let r = await send<T>("POST", first?.path ?? next, first?.body);
    for (;;) {
      if (!here.current) return false;
      if (!r.ok) {
        setTurn(null);
        setProblem(r.message);
        router.refresh();
        return false;
      }
      const t = read(r.data);
      if (t.status !== "running") {
        setTurn(null);
        setProblem(t.error ?? "");
        return t.status === "ready";
      }
      setTurn(t);
      // Another tab may be doing the work. This one then only watches.
      await new Promise((ok) => setTimeout(ok, 400));
      r = await send<T>("POST", next);
    }
  }
  return { turn, problem, setProblem, run };
}
