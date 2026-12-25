import type { Metadata } from "next";
import type { Search } from "@/components/ui";
import { site } from "./site";
/** Only what a list understands is kept from the address. */
export const queryOf = (s: Search) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(s))
    if (
      typeof v === "string" &&
      v &&
      (k.startsWith("f.") || ["q", "sort", "page", "min", "max", "stock", "sale"].includes(k))
    )
      q.set(k, v);
  return q.toString();
};
export const list = (query: string, fixed: Record<string, string> = {}) => {
  const q = new URLSearchParams(query);
  for (const [k, v] of Object.entries(fixed)) q.set(k, v);
  return site("/site/catalog", "", q.toString());
};
/** Filtered and sorted views show the same products again, so search engines keep only the plain list and its pages. */
export const listMeta = (path: string, query: string, title: string, description: string): Metadata => {
  const q = new URLSearchParams(query),
    page = Number(q.get("page")) || 1,
    plain = [...q.keys()].every((k) => k === "page");
  return {
    title: page > 1 ? `${title}, page ${page}` : title,
    description: description || `${title} at Alankara.`,
    alternates: { canonical: page > 1 && plain ? `${path}?page=${page}` : path },
    ...(!plain && { robots: { index: false, follow: true } }),
  };
};
