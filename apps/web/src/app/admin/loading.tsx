/** Shown while a page's figures are on their way. The blocks appear only when that takes over 300 ms. */
export default function Loading() {
  return (
    <div className="stack wide waiting" role="status" aria-label="Loading">
      <span className="blank title" />
      <span className="blank" />
      <span className="blank tall" />
    </div>
  );
}
