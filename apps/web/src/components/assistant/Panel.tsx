"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Icon from "../Icon";
import { time } from "../ui";
import { useAssistant } from "./Assistant";
import { Composer, Suggestions, Thread } from "./Talk";

/** Earlier conversations of this person. */
export function Earlier({ close }: { close: () => void }) {
  const { history, open, clear, current } = useAssistant(),
    [list, setList] = useState<Awaited<ReturnType<typeof history>> | null>(null),
    get = useRef(history);
  useEffect(() => {
    let here = true;
    get.current().then((l) => here && setList(l));
    return () => {
      here = false;
    };
  }, []);
  if (!list) return <p className="soft">Loading</p>;
  return (
    <section className="stack tight" aria-label="Earlier conversations">
      <h3>Earlier conversations</h3>
      {!list.length && <p className="soft">Nothing yet.</p>}
      <ul className="log">
        {list.map((c) => (
          <li key={c.id} className="row between">
            <span>
              <button
                type="button"
                className="link"
                aria-current={c.id === current || undefined}
                onClick={() => {
                  open(c.id);
                  close();
                }}
              >
                {c.title || "A conversation without words"}
              </button>
              <br />
              <span className="soft small">{time(c.updated_at)}</span>
            </span>
            <button
              type="button"
              className="link"
              onClick={async () => {
                if (await clear(c.id, c.title)) setList(list.filter((x) => x.id !== c.id));
              }}
            >
              Clear<span className="unseen"> {c.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
/** The assistant beside every page. On the dashboard the same conversation is part of the page. */
export default function Panel() {
  const { view, show, start, messages, busy } = useAssistant(),
    [earlier, setEarlier] = useState(false),
    [ideas, setIdeas] = useState(false),
    launcher = useRef<HTMLButtonElement>(null),
    path = usePathname();
  if (path === "/admin") return null;
  if (view === "closed")
    return (
      <button ref={launcher} type="button" className="btn launcher" onClick={() => show("side")}>
        <Icon name="ask" />
        {busy ? "Assistant is working" : "Assistant"}
      </button>
    );
  const minimize = () => {
    show("closed");
    launcher.current?.focus();
  };
  return (
    <aside
      className={`assistant ${view === "side" ? "docked" : "large"}`}
      aria-label="Assistant"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !(e.target as Element).closest("dialog")) minimize();
      }}
    >
      <header>
        <h2>Assistant</h2>
        <div className="row">
          <button
            type="button"
            className="link"
            onClick={() => {
              start();
              setEarlier(false);
            }}
          >
            New
          </button>
          <button type="button" className="link" aria-expanded={earlier} onClick={() => setEarlier(!earlier)}>
            History
          </button>
          <button type="button" className="link wide-only" onClick={() => show(view === "full" ? "side" : "full")}>
            {view === "full" ? "Smaller" : "Larger"}
          </button>
          <button type="button" className="link" onClick={minimize}>
            Minimize
          </button>
        </div>
      </header>
      <div className="inside">
        {earlier ? (
          <Earlier close={() => setEarlier(false)} />
        ) : messages.length ? (
          <Thread />
        ) : (
          <div className="stack">
            <p>Ask about this page or anything else. You check and confirm every change before it is made.</p>
            <Suggestions />
          </div>
        )}
      </div>
      <div className="foot">
        {messages.length > 0 && !earlier && (
          <>
            <button type="button" className="link" aria-expanded={ideas} onClick={() => setIdeas(!ideas)}>
              Suggestions
            </button>
            {ideas && <Suggestions />}
          </>
        )}
        <Composer label="Your question" />
      </div>
    </aside>
  );
}
