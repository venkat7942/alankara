import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import { Cards, usd } from "./Card";
import Filters, { type Chip } from "./Filters";

const LABELS = [
  ["", "Featured"],
  ["newest", "Newest"],
  ["price_up", "Price, low to high"],
  ["price_down", "Price, high to low"],
  ["discount", "Biggest saving"],
  ["name", "Name, A to Z"],
  ["name_down", "Name, Z to A"],
] as const;
/** Products with filters, for a category, a collection, a search or everything. */
export default function Listing({
  path,
  query,
  data: d,
  title,
}: {
  path: string;
  query: string;
  data: Answer<"/site/catalog">;
  title: string;
}) {
  const q = new URLSearchParams(query),
    without = (change: (x: URLSearchParams) => void) => {
      const x = new URLSearchParams(query);
      x.delete("page");
      change(x);
      return x.size ? `${path}?${x}` : path;
    };
  const chips: Chip[] = [
    ...d.filters.flatMap((f) =>
      f.choices
        .filter((c) => c.chosen)
        .map((c) => ({
          label: c.label,
          href: without((x) => {
            const left = (x.get(`f.${f.key}`) ?? "").split(",").filter((v) => v && v !== c.value);
            if (left.length) x.set(`f.${f.key}`, left.join(","));
            else x.delete(`f.${f.key}`);
          }),
        })),
    ),
    ...(q.get("min") || q.get("max")
      ? [
          {
            label:
              q.get("min") && q.get("max")
                ? `${usd(Number(q.get("min")))} to ${usd(Number(q.get("max")))}`
                : q.get("min")
                  ? `From ${usd(Number(q.get("min")))}`
                  : `Up to ${usd(Number(q.get("max")))}`,
            href: without((x) => {
              x.delete("min");
              x.delete("max");
            }),
          },
        ]
      : []),
    ...(q.get("stock") ? [{ label: "In stock", href: without((x) => x.delete("stock")) }] : []),
    ...(q.get("sale") ? [{ label: "On sale", href: without((x) => x.delete("sale")) }] : []),
  ];
  const clear = without((x) => {
    for (const k of [...x.keys()]) if (k !== "q" && k !== "sort") x.delete(k);
  });
  const page = (n: number) => without((x) => n > 1 && x.set("page", String(n)));
  return (
    <div className="s-in s-page">
      <nav aria-label="Breadcrumb" className="s-crumbs">
        <Link href="/">Home</Link>
        {d.crumbs.slice(0, -1).map((c) => (
          <Link key={c.slug} href={`/shop/${c.slug}`}>
            {c.name}
          </Link>
        ))}
      </nav>
      <h1>
        {title} {d.title_local && <span lang="te">{d.title_local}</span>}
      </h1>
      {d.description && <p className="s-lead pre">{d.description}</p>}
      {d.subcategories.length > 0 && (
        <nav aria-label="Categories" className="s-subs">
          {d.subcategories.map((c) => (
            <Link key={c.slug} href={`/shop/${c.slug}`}>
              {c.name} <span className="soft num">{c.count}</span>
            </Link>
          ))}
        </nav>
      )}
      <Filters
        path={path}
        query={query}
        filters={d.filters}
        price={d.price}
        inStock={d.in_stock}
        onSale={d.on_sale}
        total={d.total}
        chips={chips}
        clear={clear}
        sorts={LABELS.map(([value, label]) => ({ value, label }))}
      >
        {d.products.length ? (
          <Cards products={d.products} first />
        ) : (
          <div className="s-none">
            <p>
              {chips.length
                ? "Nothing fits all of these together."
                : q.get("q")
                  ? `Nothing found for “${q.get("q")}”.`
                  : "Nothing here yet."}
            </p>
            {chips.length ? <Link href={clear}>Clear the filters</Link> : <Link href="/shop">See everything</Link>}
          </div>
        )}
        {d.pages > 1 && (
          <nav aria-label="Pages" className="row between">
            {d.page > 1 ? (
              <Link className="btn plain" href={page(d.page - 1)}>
                Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="soft">
              Page {d.page} of {d.pages}
            </span>
            {d.page < d.pages ? (
              <Link className="btn plain" href={page(d.page + 1)}>
                Next
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </Filters>
    </div>
  );
}
