import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import { Cards } from "./Card";
import Drawing from "./Drawing";
import Muggu, { diamond } from "./Muggu";

type Shop = Answer<"/site/shop">;
type Section = Answer<"/site/home">["sections"][number];
/** The home page, from the sections in the Website Manager. */
export default function Home({ shop, sections }: { shop: Shop; sections: Section[] }) {
  if (!sections.length)
    return (
      <div className="s-in s-page">
        <h1>{shop.name}</h1>
        <p className="s-lead">Sarees, jewellery, home and pooja pieces from the workshops of India.</p>
        <p>
          <Link className="btn" href="/shop">
            See everything
          </Link>
        </p>
      </div>
    );
  return sections.map((s, i) => {
    const Title = i ? "h2" : "h1";
    if (s.kind === "banner")
      return (
        <section key={s.id} className={`s-hero ${s.image ? "with-photo" : ""}`}>
          <div className="s-in">
            <div>
              <Title>{s.title}</Title>
              {s.text && <p>{s.text}</p>}
              {s.button && s.link && (
                <Link className="btn s-light" href={s.link}>
                  {s.button}
                </Link>
              )}
            </div>
            <div className="s-art">
              <Muggu dots={diamond(3)} draw={i === 0} />
              {s.image && <img src={s.image} alt="" />}
            </div>
          </div>
        </section>
      );
    if (s.kind === "categories") {
      const mains = shop.categories.filter((c) => !c.parent_id && c.products > 0);
      if (!mains.length) return null;
      return (
        <section key={s.id} className="s-in s-part">
          <Title>{s.title}</Title>
          <ul className="s-kinds">
            {mains.map((c) => (
              <li key={c.id}>
                <Link href={`/shop/${c.slug}`}>
                  <span className="s-draw">
                    {c.image ? <img src={c.image} alt="" loading="lazy" /> : <Drawing slug={c.slug} />}
                  </span>
                  <span className="s-kind">{c.name}</span>
                  <span lang="te">{c.name_local}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      );
    }
    if (s.kind === "text")
      return (
        <section key={s.id} className="s-in s-part s-say">
          <Title>{s.title}</Title>
          {s.text && <p className="pre">{s.text}</p>}
          {s.button && s.link && <Link href={s.link}>{s.button}</Link>}
        </section>
      );
    return (
      <section key={s.id} className="s-in s-part">
        <div className="row between">
          <Title>{s.title}</Title>
          <Link href={s.kind === "collection" ? `/collections/${s.collection}` : "/shop"}>
            See all<span className="s-unseen"> of {s.title}</span>
          </Link>
        </div>
        <Cards products={s.products.slice(0, 4)} />
      </section>
    );
  });
}
