"use client";
import { useEffect, useState } from "react";
import type { SiteCard } from "@alankara/shared/dto/site";
import { Cards } from "./Card";
import { cardsOf, useSaved } from "./saved";
import Link from "next/link";

/** Products this browser remembers: the wishlist, or the ones last seen. */
export default function Kept({
  what,
  without,
  title,
}: {
  what: "wishlist" | "seen";
  without?: string;
  title?: string;
}) {
  const ids = useSaved()[what].filter((x) => x !== without),
    asked = ids.slice(0, what === "seen" ? 4 : 60).join(),
    [found, setFound] = useState<{ asked: string; cards: SiteCard[]; error: string }>();
  useEffect(() => {
    if (!asked) return;
    let on = true;
    void cardsOf<SiteCard[]>(asked.split(",")).then(
      (r) => on && setFound({ asked, cards: r.ok ? r.data : [], error: r.message }),
    );
    return () => {
      on = false;
    };
  }, [asked]);
  const cards = (asked && found?.cards.filter((c) => ids.includes(c.id))) || [];
  if (what === "seen")
    return cards.length ? (
      <section className="s-in s-part">
        <h2>{title}</h2>
        <Cards products={cards} />
      </section>
    ) : null;
  if (!asked)
    return (
      <div className="s-none">
        <p>Nothing saved yet. Press the heart on a product and it waits for you here, in this browser.</p>
        <Link href="/shop">Look around</Link>
      </div>
    );
  if (!found) return <p role="status">Loading</p>;
  return (
    <>
      {found.error && <p className="error">{found.error}</p>}
      {cards.length < ids.length && !found.error && found.asked === asked && (
        <p className="soft">{ids.length - cards.length} you saved can no longer be bought here.</p>
      )}
      <Cards products={cards} />
    </>
  );
}
