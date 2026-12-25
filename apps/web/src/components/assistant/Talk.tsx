"use client";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { STARTERS, TOPICS } from "@alankara/shared/utilities/assistant";
import { recordOf, useAssistant } from "./Assistant";
import PartView from "./Parts";

/** What was said, newest last. The last question stays in view while its answer grows below it. */
export function Thread() {
  const { messages, busy, doing } = useAssistant(),
    asked = useRef<HTMLDivElement>(null),
    question = messages.findLast((m) => m.role === "user")?.id,
    size = messages.at(-1)?.parts.length ?? 0;
  useEffect(() => {
    if (busy) asked.current?.scrollIntoView({ block: "start" });
  }, [question, size, busy]);
  if (!messages.length) return null;
  return (
    <div className="thread" role="log" aria-label="Conversation" aria-live="polite" aria-busy={busy}>
      {messages.map((m, i) => (
        <div key={m.id} ref={m.id === question ? asked : undefined} className={m.role === "user" ? "mine" : "answer"}>
          <span className="unseen">{m.role === "user" ? "You" : "Assistant"}</span>
          {m.parts.map((p, n) => (
            <PartView key={p.kind === "confirm" ? p.id : n} part={p} live={i === messages.length - 1} />
          ))}
          {busy && i === messages.length - 1 && <p className="soft">{doing ? `${doing}…` : "Thinking…"}</p>}
        </div>
      ))}
    </div>
  );
}
/** The box. Enter sends, Shift and Enter starts a new line. */
export function Composer({ label }: { label: string }) {
  const { text, setText, files, attach, detach, ask, stop, busy, problem, box } = useAssistant(),
    id = useId(),
    picker = useRef<HTMLInputElement>(null),
    uploading = files.some((f) => !f.id);
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="paper">
        <textarea
          ref={box}
          id={id}
          rows={2}
          value={text}
          maxLength={4000}
          placeholder="Ask about your business, add a product, manage an order or upload an invoice..."
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // While a Telugu keyboard is still composing a letter, Enter belongs to the keyboard.
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            ask();
          }}
        />
        {files.length > 0 && (
          <ul className="chips">
            {files.map((f) => (
              <li key={f.key} className="chip">
                {f.id ? f.name : `Uploading ${f.name}`}
                {f.id && (
                  <button type="button" className="link" onClick={() => detach(f.key)}>
                    Remove<span className="unseen"> {f.name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="row between">
          <button type="button" className="link" onClick={() => picker.current?.click()}>
            Attach a file
          </button>
          <input
            ref={picker}
            type="file"
            hidden
            multiple
            aria-label="Attach a file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.csv"
            onChange={(e) => {
              if (e.target.files?.length) attach([...e.target.files]);
              e.target.value = "";
            }}
          />
          {busy ? (
            <button type="button" className="btn plain" onClick={stop}>
              Stop
            </button>
          ) : (
            <button className="btn" disabled={uploading || (!text.trim() && !files.length)}>
              Send
            </button>
          )}
        </div>
      </div>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
/** Ready questions by topic. A click fills the box, nothing more. */
export function Suggestions() {
  const { suggest, roles } = useAssistant(),
    record = recordOf(usePathname()),
    [open, setOpen] = useState(""),
    all = roles.includes("admin") || roles.includes("auditor"),
    topics = TOPICS.filter((t) => all || !t.roles || t.roles.some((r) => roles.includes(r))),
    topic = topics.find((t) => t.key === open),
    // On a record, “next” is about that record.
    first = record ? [STARTERS[1]!, STARTERS[0]!] : STARTERS;
  const chips = (list: { text: string }[]) =>
    list.map((p) => (
      <button key={p.text} type="button" className="chip" onClick={() => suggest(p.text)}>
        {p.text}
      </button>
    ));
  return (
    <div className="stack tight suggestions">
      <div className="chips">{chips(first)}</div>
      <div className="topics" role="group" aria-label="Topics">
        {topics.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-expanded={t.key === open}
            onClick={() => setOpen(t.key === open ? "" : t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {topic && (
        <div className="chips" role="group" aria-label={topic.label}>
          {chips(topic.prompts)}
        </div>
      )}
    </div>
  );
}
