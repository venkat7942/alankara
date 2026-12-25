"use client";
import { useState } from "react";
import { useAssistant } from "./Assistant";
import { Earlier } from "./Panel";
import { Composer, Suggestions, Thread } from "./Talk";

/** The first thing on the first page: say what you want to do. */
export default function HomeChat() {
  const { messages, start, clear, current } = useAssistant(),
    [earlier, setEarlier] = useState(false);
  return (
    <section className="home-chat" aria-label="Assistant">
      {earlier ? <Earlier close={() => setEarlier(false)} /> : <Thread />}
      <Composer label="What would you like to accomplish today?" />
      <Suggestions />
      <div className="row">
        {messages.length > 0 && (
          <>
            <button type="button" className="link" onClick={start}>
              New conversation
            </button>
            {current && (
              <button type="button" className="link" onClick={() => clear(current, "")}>
                Clear conversation
              </button>
            )}
          </>
        )}
        <button type="button" className="link" aria-expanded={earlier} onClick={() => setEarlier(!earlier)}>
          {earlier ? "Close earlier conversations" : "Earlier conversations"}
        </button>
      </div>
    </section>
  );
}
/** Fills the box with a question about something on the page. */
export function AskAbout({ text, what }: { text: string; what: string }) {
  const { suggest } = useAssistant();
  return (
    <button type="button" className="link" onClick={() => suggest(text)}>
      Ask<span className="unseen"> about {what}</span>
    </button>
  );
}
