export default function NotFound() {
  return (
    <main className="gate stack">
      <h1>This page is not here</h1>
      <p>The record may have been removed, or your role cannot open it.</p>
      <div>
        <a className="btn" href="/admin">
          Go to the start
        </a>
      </div>
    </main>
  );
}
