import Link from "next/link";
export default function NotFound() {
  return (
    <main className="gate stack">
      <h1>This page is not here</h1>
      <p>The address may have a typo, the page may be gone, or your sign-in may not open it.</p>
      <div>
        <Link className="btn" href="/">
          Go to the start
        </Link>
      </div>
    </main>
  );
}
