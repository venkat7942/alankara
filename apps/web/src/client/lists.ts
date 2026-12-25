import "server-only";
import type { Beside } from "@/components/RecordBar";
import { one, type Search } from "@/components/ui";

/** The list a record was opened from, kept in its address, so Back, Previous and Next follow the same filters. */
export const listOf = (s: Search) => {
  const q = new URLSearchParams(
    Object.entries(s).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
  );
  return q.toString();
};
export const opened = (href: string, s: Search) => {
  const list = listOf(s);
  return list ? `${href}?from=${encodeURIComponent(list)}` : href;
};
type Page = { rows: { id: string }[]; more: boolean };
/** Finds the records before and after this one, also across pages. */
export async function beside(
  path: string,
  id: string,
  s: Search,
  load: (search: Search) => Promise<Page>,
): Promise<Beside> {
  const from = one(s, "from"),
    search: Search = Object.fromEntries(new URLSearchParams(from)),
    page = Math.max(1, Number(search.page) || 1),
    at = (x: string | undefined, p: number) => {
      if (!x) return null;
      const q = new URLSearchParams(from);
      if (p > 1) q.set("page", String(p));
      else q.delete("page");
      return `${path}/${x}${q.size ? `?from=${encodeURIComponent(q.toString())}` : ""}`;
    },
    list = await load(search).catch((): Page => ({ rows: [], more: false })),
    n = list.rows.findIndex((r) => r.id === id),
    back = from ? `${path}?${from}` : path;
  if (n < 0) return { previous: null, next: null, back };
  const before =
      n > 0
        ? list.rows[n - 1]?.id
        : page > 1
          ? (await load({ ...search, page: String(page - 1) })).rows.at(-1)?.id
          : undefined,
    after =
      n < list.rows.length - 1
        ? list.rows[n + 1]?.id
        : list.more
          ? (await load({ ...search, page: String(page + 1) })).rows[0]?.id
          : undefined;
  return {
    previous: at(before, n > 0 ? page : page - 1),
    next: at(after, n < list.rows.length - 1 ? page : page + 1),
    back,
  };
}
