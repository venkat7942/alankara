import Link from "next/link";
import type { ReactNode } from "react";
import { Status } from "./ui";

export type Beside = { previous: string | null; next: string | null; back: string };
/** The top of every record: where you are, back to the same list, the records beside it, and what you can do. */
export default function RecordBar({
  crumbs,
  title,
  local,
  status,
  entity,
  pills,
  beside,
  children,
  more,
}: {
  crumbs: [href: string, label: string][];
  title: string;
  local?: string;
  status?: string;
  entity?: string;
  pills?: ReactNode;
  beside: Beside;
  /** The main action and one or two more. */
  children?: ReactNode;
  /** Everything else, behind one button. */
  more?: ReactNode;
}) {
  return (
    <header className="stack tight">
      <div className="row between">
        <nav aria-label="Breadcrumb" className="crumbs">
          {crumbs.map(([href, label], i) => (
            <Link key={href} href={i === crumbs.length - 1 ? beside.back : href}>
              {label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Records in this list" className="beside">
          <Step href={beside.previous} label="Previous" />
          <Step href={beside.next} label="Next" />
        </nav>
      </div>
      <div className="row between">
        <div className="row">
          <h1>{title}</h1>
          {local && <span className="soft">{local}</span>}
          {status && <Status value={status} entity={entity} />}
          {pills}
        </div>
        <div className="row">
          {children}
          {more && (
            <details className="menu">
              <summary className="btn plain">More actions</summary>
              <div className="stack tight">{more}</div>
            </details>
          )}
        </div>
      </div>
    </header>
  );
}
function Step({ href, label }: { href: string | null; label: string }) {
  return href ? (
    <Link href={href} scroll={false}>
      {label}
    </Link>
  ) : (
    <span aria-disabled="true" title={`No ${label.toLowerCase()} record in this list`}>
      {label}
    </span>
  );
}
