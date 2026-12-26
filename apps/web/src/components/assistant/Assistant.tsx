"use client";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import type { AssistantEvent, ConfirmCard, Part } from "@alankara/shared/dto/assistant";
import type { Role } from "@alankara/shared/types/actor";
import { send } from "@/client/send";
import { uploadFile } from "@/client/upload";
import { useConfirm } from "../ConfirmDialog";

export type Message = { id: string; role: "user" | "assistant"; parts: Part[] };
export type View = "closed" | "side" | "full";
type Attached = { key: string; name: string; id?: string };
type Conversation = { id: string; title: string; updated_at: string };
type Assistant = {
  roles: Role[];
  messages: Message[];
  current: string | null;
  busy: boolean;
  /** What it is doing right now, such as “Find suppliers”. */
  doing: string;
  problem: string;
  text: string;
  setText: (t: string) => void;
  files: Attached[];
  attach: (files: File[]) => void;
  detach: (key: string) => void;
  ask: (text?: string) => void;
  stop: () => void;
  /** Puts words in the box and the cursor behind them. Nothing is sent. */
  suggest: (text: string) => void;
  box: RefObject<HTMLTextAreaElement | null>;
  view: View;
  show: (v: View) => void;
  start: () => void;
  clear: (id: string, title: string) => Promise<boolean>;
  open: (id: string) => Promise<void>;
  history: () => Promise<Conversation[]>;
  update: (card: ConfirmCard) => void;
};
const Context = createContext<Assistant | null>(null);
export const useAssistant = () => useContext(Context)!;

const RECORDS: Record<string, string> = {
  products: "product",
  suppliers: "supplier",
  "purchase-orders": "purchase_order",
  shipments: "shipment",
  bills: "bill",
  orders: "order",
};
/** The record whose page is open, so “this” and “next” mean something. */
export function recordOf(path: string) {
  const [, , list, id] = path.split("/");
  return list && RECORDS[list] && /^[0-9a-f-]{36}$/.test(id ?? "") ? { type: RECORDS[list], id: id! } : null;
}
const keep = (key: string, value: string | null) => {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    // The conversation is still in the history.
  }
};
const kept = (key: string) => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const CONVERSATION = "assistant",
  VIEW = "assistant-view";

/** One conversation that stays with the person while they move through the admin. */
export default function AssistantProvider({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const router = useRouter(),
    path = usePathname();
  const [messages, setMessages] = useState<Message[]>([]),
    [current, setCurrent] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [doing, setDoing] = useState(""),
    [problem, setProblem] = useState(""),
    [text, setText] = useState(""),
    [files, setFiles] = useState<Attached[]>([]),
    [view, setView] = useState<View>("closed");
  const box = useRef<HTMLTextAreaElement>(null),
    running = useRef<AbortController | null>(null),
    id = useRef<string | null>(null),
    where = useRef(path);
  const [sure, dialog] = useConfirm();
  useEffect(() => {
    where.current = path;
  }, [path]);

  const adopt = useCallback((next: string | null) => {
      id.current = next;
      setCurrent(next);
      keep(CONVERSATION, next);
    }, []),
    show = useCallback((v: View) => {
      flushSync(() => setView(v));
      keep(VIEW, v);
      if (v !== "closed") box.current?.focus();
    }, []),
    load = useCallback(async (which: string) => {
      const r = await send<{ messages: Message[] }>("GET", `/assistant/conversations/${which}`);
      if (id.current !== which) return true;
      if (r.ok) setMessages(r.data.messages);
      else if (r.status !== 404) setProblem(r.message);
      return r.ok;
    }, []);
  // After a reload the conversation and the panel come back.
  useEffect(() => {
    const was = kept(CONVERSATION),
      v = kept(VIEW);
    (async () => {
      if (v === "side" || v === "full") setView(v);
      if (!was) return;
      adopt(was);
      if (!(await load(was)) && id.current === was) adopt(null);
    })();
    return () => running.current?.abort();
  }, [load, adopt]);

  const value = useMemo<Assistant>(() => {
    const put = (change: (parts: Part[]) => Part[]) =>
        setMessages((all) => {
          const last = all.at(-1);
          return last?.role === "assistant" ? [...all.slice(0, -1), { ...last, parts: change(last.parts) }] : all;
        }),
      said = (more: string) =>
        put((parts) => {
          const last = parts.at(-1);
          return last?.kind === "text"
            ? [...parts.slice(0, -1), { ...last, text: last.text + more }]
            : [...parts, { kind: "text", text: more }];
        }),
      start = () => {
        running.current?.abort();
        adopt(null);
        setMessages([]);
        setFiles([]);
        setText("");
        setProblem("");
        setTimeout(() => box.current?.focus());
      },
      told = (e: AssistantEvent) => {
        if (e.type === "conversation") adopt(e.id);
        if (e.type === "doing") setDoing(e.text);
        if (e.type === "text") {
          setDoing("");
          said(e.text);
        }
        if (e.type === "part") {
          put((parts) => [...parts, e.part]);
          const to = e.part.kind === "links" && e.part.open && e.part.links[0]?.href;
          if (to && to.startsWith("/admin")) {
            // On a phone the panel would hide the page that was asked for.
            const wide = window.matchMedia("(min-width: 1180px)").matches;
            setView(wide ? "side" : "closed");
            keep(VIEW, wide ? "side" : "closed");
            router.push(to);
          }
        }
      };
    async function ask(given?: string) {
      const question = (given ?? text).trim(),
        sent = given === undefined ? files : [];
      if (busy || (!question && !sent.length) || sent.some((f) => !f.id)) return;
      const control = new AbortController();
      running.current = control;
      setBusy(true);
      setProblem("");
      setDoing("");
      if (given === undefined) {
        setText("");
        setFiles([]);
      }
      setMessages((all) => [
        ...all,
        {
          id: crypto.randomUUID(),
          role: "user",
          parts: [
            ...sent.map((f) => ({ kind: "file" as const, name: f.name })),
            ...(question ? [{ kind: "text" as const, text: question }] : []),
          ],
        },
        { id: crypto.randomUUID(), role: "assistant", parts: [] },
      ]);
      let ended = false,
        trouble = "";
      try {
        const r = await fetch("/api/v1/assistant/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation: id.current,
            text: question,
            files: sent.map((f) => f.id),
            page: where.current,
            record: recordOf(where.current),
          }),
          signal: control.signal,
        });
        if (!r.ok || !r.body) {
          const answer = await r.json().catch(() => ({}));
          trouble =
            r.status === 401
              ? "You were signed out. Sign in again in another tab, then ask again here."
              : (answer.error?.message ?? "The assistant could not be reached. Try again.");
        } else {
          const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
          let rest = "";
          for (;;) {
            const { done, value: chunk } = await reader.read();
            if (done) break;
            const lines = (rest + chunk).split("\n");
            rest = lines.pop()!;
            for (const l of lines.filter(Boolean)) {
              const e = JSON.parse(l) as AssistantEvent;
              if (e.type === "end") ended = true;
              else if (!control.signal.aborted) told(e);
            }
          }
          if (!ended) trouble = "The connection broke before the answer was complete. Ask again.";
        }
      } catch {
        trouble = "The connection broke before the answer was complete. Check it, then ask again.";
      }
      // A new conversation was started in the meantime, so this one no longer has a place on the screen.
      if (running.current !== control) return;
      // The stored conversation takes the place of the live one first. An answer sent in between would be lost.
      if (!control.signal.aborted && !trouble && id.current) await load(id.current);
      if (running.current !== control) return;
      running.current = null;
      setBusy(false);
      setDoing("");
      if (control.signal.aborted) put((parts) => [...parts, { kind: "notice", tone: "info", text: "Stopped." }]);
      else if (trouble) {
        put((parts) => [...parts, { kind: "notice", tone: "error", text: trouble }]);
        // Nothing was answered, so the question goes back in the box.
        if (!ended && given === undefined) setText((t) => t || question);
      } else if (id.current) {
        // Once it is drawn, the next question is ready to be answered without a click. Words being written stay in place.
        setTimeout(() => {
          const now = document.activeElement;
          if (!(now instanceof HTMLTextAreaElement && now.value))
            document.querySelector<HTMLElement>("[data-answer]")?.focus({ preventScroll: true });
        }, 60);
      }
    }
    async function attach(all: File[]) {
      setProblem("");
      const added = all.slice(0, 10).map((file) => ({ file, key: crypto.randomUUID() }));
      setFiles((f) => [...f, ...added.map((x) => ({ key: x.key, name: x.file.name }))]);
      if (!id.current) {
        const r = await send<{ id: string }>("POST", "/assistant/conversations");
        if (!r.ok) {
          setFiles((f) => f.filter((x) => !added.some((y) => y.key === x.key)));
          return setProblem(r.message);
        }
        adopt(r.data.id);
      }
      const owner = { type: "conversation", id: id.current! };
      for (const { file, key } of added)
        try {
          const document = await uploadFile(owner, "other", file);
          setFiles((f) => f.map((x) => (x.key === key ? { ...x, id: document } : x)));
        } catch (e) {
          setFiles((f) => f.filter((x) => x.key !== key));
          setProblem(`${file.name}: ${(e as Error).message || "The upload failed. Try again."}`);
        }
    }
    return {
      roles,
      messages,
      current,
      busy,
      doing,
      problem,
      text,
      setText,
      files,
      attach,
      detach: (key) => setFiles((f) => f.filter((x) => x.key !== key)),
      ask,
      stop: () => running.current?.abort(),
      suggest: (t) => {
        // Drawn at once, so the first key pressed after the click already lands in the box.
        flushSync(() => setText(t));
        box.current?.focus();
        box.current?.setSelectionRange(t.length, t.length);
        box.current?.scrollIntoView({ block: "nearest" });
      },
      box,
      view,
      show,
      start,
      clear: async (which, title) => {
        const yes = await sure({
          title: `Clear “${title || "this conversation"}”?`,
          text: "Its words and attached files are deleted. What you confirmed in it stays done.",
          action: "Clear conversation",
          keep: "Keep it",
          danger: true,
        });
        if (!yes) return false;
        const r = await send("DELETE", `/assistant/conversations/${which}`);
        if (!r.ok) {
          setProblem(r.message);
          return false;
        }
        if (id.current === which) start();
        return true;
      },
      open: async (which) => {
        running.current?.abort();
        running.current = null;
        setBusy(false);
        setProblem("");
        setMessages([]);
        adopt(which);
        await load(which);
      },
      history: async () => {
        const r = await send<Conversation[]>("GET", "/assistant/conversations");
        if (!r.ok) setProblem(r.message);
        return r.ok ? r.data : [];
      },
      update: (card) => {
        setMessages((all) =>
          all.map((m) => ({ ...m, parts: m.parts.map((p) => (p.kind === "confirm" && p.id === card.id ? card : p)) })),
        );
        // What is on the page behind may just have changed.
        if (card.status === "done") router.refresh();
      },
    };
  }, [busy, current, doing, files, load, messages, problem, roles, router, show, sure, text, adopt, view]);
  return (
    <Context.Provider value={value}>
      {children}
      {dialog}
    </Context.Provider>
  );
}
