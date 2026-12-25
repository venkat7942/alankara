import Link from "next/link";
import { LISTS, workOf, type Work } from "@alankara/shared/utilities/work";
import { one, type Search } from "./ui";
/** Says that a list only shows one kind of waiting work, and how to see everything again. */
export default function Waiting({ list, s }: { list: Work["list"]; s: Search }) {
  const w = workOf(list, one(s, "needs"));
  if (!w) return null;
  return (
    <p className="row" role="status">
      <span className="strong">Only: {w.many}</span> <Link href={LISTS[list]}>Show all</Link>
    </p>
  );
}
