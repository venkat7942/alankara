"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { send } from "@/client/send";

export type Entry = { id: string; label: ReactNode; name: string; hidden?: boolean; locked?: boolean };
/** A list you put in your own order. With `hides`, parts can be hidden too; a locked part says why it cannot. */
export default function Arrange({
  entries,
  path,
  method = "POST",
  body = {},
  hides,
  label,
}: {
  entries: Entry[];
  path: string;
  method?: "POST" | "PUT";
  body?: Record<string, unknown>;
  hides?: boolean;
  label: string;
}) {
  const router = useRouter(),
    given = entries.map((e) => `${e.id}${e.hidden ? "-" : "+"}`).join(),
    [known, setKnown] = useState(given),
    [order, setOrder] = useState(entries.map((e) => ({ id: e.id, hidden: e.hidden ?? false }))),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  if (known !== given) {
    setKnown(given);
    setOrder(entries.map((e) => ({ id: e.id, hidden: e.hidden ?? false })));
  }
  async function keep(next: typeof order) {
    const before = order;
    setOrder(next);
    setBusy(true);
    const r = await send(method, path, {
      ...body,
      ...(hides ? { items: next.map((n) => ({ key: n.id, hidden: n.hidden })) } : { ids: next.map((n) => n.id) }),
    });
    setBusy(false);
    setError(r.ok ? "" : r.message);
    if (r.ok) router.refresh();
    else setOrder(before);
  }
  const move = (i: number, by: number) => {
    const next = [...order];
    next.splice(i + by, 0, next.splice(i, 1)[0]!);
    void keep(next);
  };
  return (
    <div className="stack tight">
      <ol className="arrange" aria-label={label}>
        {order.map((o, i) => {
          const e = entries.find((x) => x.id === o.id);
          if (!e) return null;
          return (
            <li key={o.id} className={o.hidden ? "faded" : ""}>
              <div>{e.label}</div>
              <div className="row">
                {hides &&
                  (e.locked ? (
                    <span className="soft small">Always shown</span>
                  ) : (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={!o.hidden}
                        disabled={busy}
                        onChange={(x) =>
                          void keep(order.map((y) => (y.id === o.id ? { ...y, hidden: !x.target.checked } : y)))
                        }
                      />
                      <span>
                        Show<span className="unseen"> {e.name}</span>
                      </span>
                    </label>
                  ))}
                <button type="button" className="link" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                  Move up<span className="unseen"> {e.name}</span>
                </button>
                <button
                  type="button"
                  className="link"
                  disabled={busy || i === order.length - 1}
                  onClick={() => move(i, 1)}
                >
                  Move down<span className="unseen"> {e.name}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
