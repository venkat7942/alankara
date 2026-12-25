"use client";
import { useState } from "react";
import { send } from "@/client/send";
/** Asks the AI service one very short question and says what came back. */
export default function Check() {
  const [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <div className="stack tight" style={{ justifyItems: "start" }}>
      <button
        type="button"
        className="btn plain"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setAnswer(null);
          const r = await send<{ ok: boolean; message: string }>("POST", "/assistant/test");
          setBusy(false);
          setAnswer(r.ok ? r.data : { ok: false, message: r.message });
        }}
      >
        {busy ? "Testing" : "Test connection"}
      </button>
      {answer && (
        <p className={answer.ok ? "good" : "error"} role="status">
          {answer.message}
        </p>
      )}
    </div>
  );
}
