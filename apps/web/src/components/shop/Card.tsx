import Link from "next/link";
import type { SiteCard } from "@alankara/shared/dto/site";
import { formatMoney } from "@alankara/shared/utilities/money";
import WishButton from "./WishButton";

export const usd = (n: number) => formatMoney(n, "USD");
export const STATES: Record<string, string> = {
  coming_soon: "Coming soon",
  sold_out: "Sold out",
  no_price: "Not for sale yet",
  no_checkout: "Not for sale yet",
  not_synced: "Not for sale yet",
};
export default function Card({ p, first }: { p: SiteCard; first?: boolean }) {
  return (
    <li className="s-card">
      <Link href={`/products/${p.slug}`}>
        <span className="s-photo">
          {p.image && (
            <img
              src={p.image.medium}
              srcSet={`${p.image.small} 480w, ${p.image.medium} 960w`}
              sizes="(min-width: 1000px) 25vw, (min-width: 640px) 33vw, 50vw"
              alt={p.image.alt}
              width={p.image.width}
              height={p.image.height}
              loading={first ? "eager" : "lazy"}
              fetchPriority={first ? "high" : undefined}
            />
          )}
          {p.badge && <span className="s-badge">{p.badge}</span>}
        </span>
        <span className="s-name">{p.name}</span>
      </Link>
      <span className="s-price">
        {p.from_minor !== null && (
          <>
            {p.to_minor !== p.from_minor && "From "}
            {p.was_minor ? (
              <>
                <b className="s-sale">{usd(p.from_minor)}</b> <s>{usd(p.was_minor)}</s>
              </>
            ) : (
              usd(p.from_minor)
            )}
          </>
        )}
      </span>
      <span className="s-note">
        {p.buy !== "ok"
          ? STATES[p.buy]
          : p.left !== null
            ? `Only ${p.left} left`
            : p.colors.length > 1
              ? `${p.colors.length} colors`
              : ""}
      </span>
      <WishButton id={p.id} name={p.name} />
    </li>
  );
}
export const Cards = ({ products, first }: { products: SiteCard[]; first?: boolean }) => (
  <ul className="s-cards">
    {products.map((p, i) => (
      <Card key={p.id} p={p} first={first && i < 4} />
    ))}
  </ul>
);
