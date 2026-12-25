"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@alankara/shared/dto/catalog";
import type { Value, Values } from "@alankara/shared/utilities/fields";
import { send } from "@/client/send";

export type Saving = "saved" | "waiting" | "saving" | "failed";
type Pending = Record<string, unknown>;
/**
 * The product draft on this page. Every change is kept at once, sent a moment later, and stays on the page until the
 * server has it. Names of changes: `name`, `details.fabric`, `variant.<id>.price_minor`.
 */
export function useDraft(first: Editor) {
  const [data, setData] = useState(first),
    [pending, setPending] = useState<Pending>({}),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [state, setState] = useState<Saving>("saved"),
    [problem, setProblem] = useState("");
  const now = useRef({ pending, data }),
    line = useRef<Promise<boolean>>(Promise.resolve(true)),
    id = first.product.id;
  useEffect(() => {
    now.current = { pending, data };
  });

  const reload = useCallback(async () => {
    const r = await send<Editor>("GET", `/products/${id}/draft`);
    if (r.ok) {
      setData(r.data);
      now.current.data = r.data;
    }
    return r.ok;
  }, [id]);

  const push = useCallback(async (): Promise<boolean> => {
    const sending = now.current.pending,
      keys = Object.keys(sending);
    if (!keys.length) return true;
    setState("saving");
    const product: Record<string, unknown> = {},
      details: Record<string, unknown> = {},
      variants = new Map<string, Record<string, unknown>>();
    for (const [k, v] of Object.entries(sending)) {
      const [head, a, b] = k.split(".");
      if (head === "variant") variants.set(a!, { ...variants.get(a!), id: a, [b!]: v });
      else if (head === "details") details[a!] = v;
      else product[k] = v;
    }
    const found: Record<string, string> = {};
    let text = "";
    const failed = (r: { message: string; problems: { path: string; message: string }[] }, rows?: string[]) => {
      text ||= r.message;
      for (const p of r.problems) {
        const m = /^variants\.(\d+)\.(\w+)/.exec(p.path);
        found[m && rows ? `variant.${rows[Number(m[1])]}.${m[2]}` : p.path] = p.message;
      }
    };
    const done: string[] = [];
    if (Object.keys(product).length || Object.keys(details).length) {
      const r = await send("PUT", `/products/${id}/draft`, {
        ...product,
        ...(Object.keys(details).length && { details }),
        expected_updated_at: now.current.data.product.updated_at,
      });
      if (r.ok) done.push(...keys.filter((k) => !k.startsWith("variant.")));
      else failed(r);
    }
    if (variants.size) {
      const rows = [...variants.keys()],
        r = await send("PUT", `/products/${id}/variants`, { variants: [...variants.values()] });
      if (r.ok) done.push(...keys.filter((k) => k.startsWith("variant.")));
      else failed(r, rows);
    }
    const fresh = done.length ? await reload() : true;
    // What was typed while saving is newer, so it stays.
    setPending((p) => {
      const left = Object.fromEntries(Object.entries(p).filter(([k, v]) => !(done.includes(k) && v === sending[k])));
      now.current.pending = left;
      return left;
    });
    setErrors(found);
    setProblem(text || (fresh ? "" : "Saved, but the page could not be refreshed."));
    setState(text ? "failed" : "saved");
    return !text;
  }, [id, reload]);
  /** Saves now. Two saves never run at the same time. */
  const save = useCallback(() => (line.current = line.current.then(push, push)), [push]);

  useEffect(() => {
    if (!Object.keys(pending).length || state === "failed") return;
    const timer = setTimeout(save, 900);
    return () => clearTimeout(timer);
  }, [pending, save, state]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.keys(now.current.pending).length) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const set = (key: string, value: unknown) => {
    setPending((p) => {
      const next = { ...p, [key]: value };
      now.current.pending = next;
      return next;
    });
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)));
    setState("waiting");
    setProblem("");
  };
  const get = <K extends keyof Editor["product"]>(key: K): Editor["product"][K] =>
    (key in pending ? pending[key] : data.product[key]) as Editor["product"][K];
  const values: Values = { ...(data.product.details as Values) };
  for (const [k, v] of Object.entries(pending))
    if (k.startsWith("details."))
      if (v === null) delete values[k.slice(8)];
      else values[k.slice(8)] = v as Value;
  const variant = <K extends keyof Editor["variants"][number]>(v: Editor["variants"][number], key: K) =>
    (`variant.${v.id}.${key}` in pending ? pending[`variant.${v.id}.${key}`] : v[key]) as Editor["variants"][number][K];
  const list = (key: "collection_ids" | "related_ids") => (key in pending ? pending[key] : data[key]) as string[];
  return { data, get, set, values, variant, list, errors, state, problem, save, reload, id };
}
export type Draft = ReturnType<typeof useDraft>;
