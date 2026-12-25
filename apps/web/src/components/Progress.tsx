import type { Turn } from "@/client/turns";
export default function Progress({ turn, what }: { turn: Turn; what: string }) {
  return (
    <div className="stack tight" role="status">
      <progress max={turn.total || 1} value={turn.total ? turn.done : undefined} aria-label={what} />
      <p className="soft">
        {turn.total ? `${what}: ${turn.done} of ${turn.total}.` : `${what}.`} {turn.doing && `Now: ${turn.doing}.`} Keep
        this page open. If you leave, you can continue later.
      </p>
    </div>
  );
}
