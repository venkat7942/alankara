import Link from "next/link";
import type { ReactNode } from "react";
import type { Row } from "@alankara/shared/dto/answers";
import { timezone } from "@alankara/shared/utilities/dates";
import { formatMoney } from "@alankara/shared/utilities/money";
import ActionForm from "./ActionForm";

export { formatMoney as money };
export const words = (s: string) => {
  const t = s.replace(/[_.]/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const zoned = (d: string, o: Intl.DateTimeFormatOptions) =>
  new Date(d).toLocaleString("en-US", { timeZone: timezone(), ...o });
/** Plain dates have no time zone; moments are shown in the business time zone. */
export const day = (d: string | null | undefined) =>
  !d
    ? ""
    : d.length === 10
      ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
          timeZone: "UTC",
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : zoned(d, { month: "short", day: "numeric", year: "numeric" });
export const time = (d: string | null | undefined) =>
  d ? zoned(d, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
export const usd = (n: number | string | null | undefined) =>
  n == null ? "" : formatMoney(Math.round(Number(n)), "USD");

/** One color per status everywhere. Anything not listed is lilac: not started, or moving normally. */
const WAIT = new Set([
  "submitted",
  "negotiating",
  "sent",
  "under_review",
  "on_hold",
  "open",
  "pending",
  "payment_pending",
  "requested",
  "customs_clearance",
  "partially_received",
  "partially_paid",
  "matched",
  "received",
]);
const DONE = new Set([
  "approved",
  "active",
  "accepted",
  "delivered",
  "closed",
  "paid",
  "inspected",
  "selected",
  "awarded",
  "cleared",
  "completed",
  "processed",
  "final",
  "converted",
  "refunded",
  "replaced",
  "ready_to_ship",
  "released",
  "fulfilled",
]);
const STOP = new Set([
  "rejected",
  "cancelled",
  "suspended",
  "declined",
  "blocked",
  "void",
  "dead",
  "failed",
  "withdrawn",
]);
export function Status({ value }: { value: string }) {
  return (
    <span className={`pill ${STOP.has(value) ? "stop" : DONE.has(value) ? "done" : WAIT.has(value) ? "wait" : ""}`}>
      {words(value)}
    </span>
  );
}

export type Column<T> = { label: string; right?: boolean; cell: (row: T) => ReactNode };
export function Table<T>({
  rows,
  columns,
  empty,
  id,
}: {
  rows: T[];
  columns: Column<T>[];
  empty: string;
  id: (row: T) => string | number;
}) {
  if (!rows.length) return <p className="soft">{empty}</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} className={c.right ? "r" : ""}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={id(r)}>
              {columns.map((c) => (
                <td key={c.label} className={c.right ? "r" : ""}>
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {items
        .filter(([, v]) => v !== "" && v != null && v !== false)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
export function Head({
  title,
  back,
  children,
  status,
}: {
  title: string;
  back?: [string, string];
  children?: ReactNode;
  status?: string;
}) {
  return (
    <header className="stack tight">
      {back && (
        <Link href={back[0]} className="soft">
          {back[1]}
        </Link>
      )}
      <div className="row between">
        <div className="row">
          <h1>{title}</h1>
          {status && <Status value={status} />}
        </div>
        {children && <div className="row">{children}</div>}
      </div>
    </header>
  );
}
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="stack">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Steps({ all, at }: { all: string[]; at: string }) {
  const i = all.indexOf(at);
  if (i < 0) return null;
  return (
    <ol className="steps">
      {all.map((s, n) => (
        <li key={s} className={n <= i ? "on" : ""} aria-current={n === i ? "step" : undefined}>
          {words(s)}
        </li>
      ))}
    </ol>
  );
}
export type Search = Record<string, string | string[] | undefined>;
export const one = (s: Search, k: string) => (typeof s[k] === "string" ? (s[k] as string) : "");
export const pageOf = (s: Search) => Math.min(10_000, Math.max(1, Number.parseInt(one(s, "page")) || 1));
export function Tabs({
  path,
  name,
  value,
  options,
}: {
  path: string;
  name: string;
  value: string;
  options: [string, string][];
}) {
  return (
    <nav className="tabs" aria-label="Filter">
      {options.map(([v, l]) => (
        <Link key={v} href={v ? `${path}?${name}=${v}` : path} aria-current={v === value ? "page" : undefined}>
          {l}
        </Link>
      ))}
    </nav>
  );
}
export function Find({ value, label, keep }: { value: string; label: string; keep?: Record<string, string> }) {
  return (
    <form className="row" style={{ flexWrap: "nowrap" }}>
      {Object.entries(keep ?? {})
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
      <input type="search" name="q" defaultValue={value} aria-label={label} placeholder={label} />
      <button className="btn plain">Find</button>
    </form>
  );
}
export function Pages({ path, search, more }: { path: string; search: Search; more: boolean }) {
  const page = pageOf(search);
  if (page === 1 && !more) return null;
  const to = (n: number) => {
    const q = new URLSearchParams(
      Object.entries(search).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
    q.set("page", String(n));
    return `${path}?${q}`;
  };
  return (
    <nav className="row between" aria-label="Pages">
      {page > 1 ? (
        <Link className="btn plain" href={to(page - 1)}>
          Previous
        </Link>
      ) : (
        <span />
      )}
      <span className="soft">Page {page}</span>
      {more ? (
        <Link className="btn plain" href={to(page + 1)}>
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
const KINDS: Record<string, string> = {
  photo: "Photo",
  video: "Video",
  invoice: "Invoice",
  commercial_invoice: "Commercial invoice",
  packing_list: "Packing list",
  airway_bill: "Airway bill",
  customs: "Customs document",
  certificate: "Certificate",
  other: "Other",
};
export const kinds = (...k: string[]) => k.map((value) => ({ value, label: KINDS[value]! }));
type Doc = Pick<Row<"documents">, "id" | "kind" | "filename" | "uploaded_by" | "created_at"> & { url: string | null };
export function Documents({ rows, mine }: { rows: Doc[]; mine: string | null }) {
  return (
    <Table
      rows={rows}
      id={(d) => d.id}
      empty="No documents yet."
      columns={[
        {
          label: "Document",
          cell: (d) => (
            <a href={`/api/v1/documents/${d.id}`} target="_blank" rel="noopener">
              {d.filename}
            </a>
          ),
        },
        { label: "Type", cell: (d) => KINDS[d.kind] ?? d.kind },
        { label: "Added", cell: (d) => day(d.created_at) },
        {
          label: "",
          right: true,
          cell: (d) =>
            d.uploaded_by === mine && (
              <ActionForm
                path={`/documents/${d.id}`}
                method="DELETE"
                label="Delete"
                tone="danger"
                confirm={{ title: `Delete ${d.filename}?`, keep: "Keep file" }}
              />
            ),
        },
      ]}
    />
  );
}
export function Photos({ rows }: { rows: Doc[] }) {
  const shown = rows.filter((r) => r.url);
  return shown.length ? (
    <div className="photos">
      {shown.map((r) => (
        <img key={r.id} src={r.url!} alt={r.filename} loading="lazy" />
      ))}
    </div>
  ) : (
    <p className="soft">No photos yet.</p>
  );
}
export function Thumb({ src }: { src: string | null }) {
  return src ? (
    <img className="thumb" src={src} alt="" loading="lazy" />
  ) : (
    <span className="thumb" style={{ display: "block" }} />
  );
}
export function Trail({ rows }: { rows: Row<"status_history">[] }) {
  return (
    <ul className="log small">
      {rows.map((h) => (
        <li key={h.id}>
          <span className="strong">{words(h.to_status)}</span> by {h.actor_label}, {time(h.created_at)}
          {h.note && (
            <>
              <br />
              <span className="soft">{h.note}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
export const addressText = (a: Record<string, string> | null) =>
  a
    ? [a.name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(", "), a.country]
        .filter(Boolean)
        .join("\n")
    : "";
export const addressFields = (a: Record<string, string> = {}, name = "address") =>
  (
    [
      ["line1", "Address"],
      ["line2", "Address line 2"],
      ["city", "City"],
      ["state", "State"],
      ["postal_code", "Postal code"],
      ["country", "Country code"],
    ] as const
  ).map(([k, label]) => ({
    name: `${name}.${k}`,
    label,
    value: a?.[k] ?? "",
    placeholder: k === "country" ? "US" : undefined,
  }));
