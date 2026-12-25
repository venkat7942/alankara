import type { ReactNode } from "react";
import { Table, type Column } from "./ui";

/** Records that belong to this one, with their number and a way to add one that starts from here. */
export default function RelatedList<T>({
  id,
  title,
  rows,
  count = rows.length,
  columns,
  rowId,
  empty,
  add,
  children,
}: {
  id: string;
  title: string;
  rows: T[];
  count?: number;
  columns: Column<T>[];
  rowId: (row: T) => string | number;
  empty: ReactNode;
  add?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="stack" id={id} aria-labelledby={`${id}-title`}>
      <div className="row between">
        <h2 id={`${id}-title`}>
          {title} <span className="soft num">({count})</span>
        </h2>
        {add}
      </div>
      <Table rows={rows} columns={columns} id={rowId} empty={empty} />
      {children}
    </section>
  );
}
/** Jumps between the related lists of a long record. */
export const Jump = ({ lists }: { lists: [id: string, title: string, count: number][] }) => (
  <nav className="tabs" aria-label="Related lists">
    {lists.map(([id, title, n]) => (
      <a key={id} href={`#${id}`}>
        {title} <span className="num">{n}</span>
      </a>
    ))}
  </nav>
);
