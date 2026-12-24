"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="gate stack">
      <h1>This page did not load</h1>
      <p>Nothing was changed. Try again, and check the server logs if it keeps happening.</p>
      <div>
        <button className="btn" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
