"use client";
import { useState } from "react";
/** Sign-in and password forms. They post to our own server, never directly to the database service. */
export default function Gate({
  to,
  fields,
  button,
  extra,
}: {
  to: string;
  fields: { name: string; label: string; type: string; auto: string }[];
  button: string;
  extra?: Record<string, string>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(to, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...extra, ...Object.fromEntries(new FormData(e.currentTarget)) }),
      });
      const r = await res.json();
      if (res.ok && r.go) {
        window.location.href = r.go;
        return;
      }
      setError(typeof r.error === "string" ? r.error : "Try again.");
    } catch {
      setError("The server could not be reached. Try again.");
    }
    setBusy(false);
  }
  return (
    <form className="stack" onSubmit={send}>
      {fields.map((f) => (
        <label key={f.name} className="field">
          {f.label}
          <input name={f.name} type={f.type} autoComplete={f.auto} required />
        </label>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div>
        <button className="btn" disabled={busy}>
          {busy ? "Working" : button}
        </button>
      </div>
    </form>
  );
}
