import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import type { SiteCard } from "@alankara/shared/dto/site";
import { Cards } from "./Card";
import Drawing from "./Drawing";
import Muggu, { diamond } from "./Muggu";
import { EARRINGS, NECKLACE, type HousePicture } from "./pictures";

type Shop = Answer<"/site/shop">;
type Section = Answer<"/site/home">["sections"][number];
type Go = { label: string; link: string };
/** A photo in an arch, like a lamp niche beside a door. */
function Arch({ image, house, first }: { image?: string; house: HousePicture; first?: boolean }) {
  return (
    <figure className="s-arch">
      <span>
        {image ? (
          <img src={image} alt="" fetchPriority={first ? "high" : undefined} />
        ) : (
          <img
            src={`/shop/${house.name}-960.webp`}
            srcSet={`/shop/${house.name}-560.webp 560w, /shop/${house.name}-960.webp 960w`}
            sizes="(min-width: 760px) 26rem, 80vw"
            alt={house.alt}
            width={house.width}
            height={house.height}
            loading={first ? "eager" : "lazy"}
            fetchPriority={first ? "high" : undefined}
          />
        )}
      </span>
      {!image && <figcaption>{house.caption}</figcaption>}
    </figure>
  );
}
function Hero({
  title,
  text,
  image,
  links,
  first,
}: {
  title: string;
  text: string;
  image: string;
  links: Go[];
  first: boolean;
}) {
  const Title = first ? "h1" : "h2";
  return (
    <section className="s-hero">
      <div className="s-in">
        <div className="s-words">
          <Title>{title}</Title>
          {text && <p>{text}</p>}
          <div className="row">
            {links.map((l, i) => (
              <Link key={l.link + l.label} className={`btn ${i ? "s-line" : "s-light"}`} href={l.link}>
                {l.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="s-art">
          {image || first ? <Arch image={image} house={EARRINGS} first={first} /> : <Muggu dots={diamond(3)} />}
        </div>
      </div>
    </section>
  );
}
/** Only what is true of every order. Nothing here is a promise about delivery days, returns or price. */
const Facts = () => (
  <section className="s-facts-band" aria-label="How we work">
    <ul className="s-in">
      <li>
        <b>From workshops in India</b> bought there by us
      </li>
      <li>
        <b>Sent from the United States</b> out of our own stock
      </li>
      <li>
        <b>No account needed</b> to order or to <Link href="/track">track an order</Link>
      </li>
    </ul>
  </section>
);
function Kinds({ shop, title }: { shop: Shop; title: string }) {
  const mains = shop.categories.filter((c) => !c.parent_id && c.products > 0);
  if (!mains.length) return null;
  return (
    <section className="s-in s-part">
      <h2>{title}</h2>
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
const Row = ({ title, href, products }: { title: string; href: string; products: SiteCard[] }) => (
  <section className="s-in s-part">
    <div className="row between">
      <h2>{title}</h2>
      <Link href={href}>
        See all<span className="s-unseen"> of {title}</span>
      </Link>
    </div>
    <Cards products={products.slice(0, 4)} />
  </section>
);
/** The home page, from the sections in the Website Manager. Until some are published, the newest goods fill it. */
export default function Home({
  shop,
  sections,
  newest = [],
}: {
  shop: Shop;
  sections: Section[];
  newest?: SiteCard[];
}) {
  if (!sections.length)
    return (
      <>
        <Hero
          first
          title="Drawn by hand, worn for years"
          text={
            newest.length
              ? "Sarees, jewellery, home and pooja pieces from the workshops of India."
              : "Sarees, jewellery, home and pooja pieces from the workshops of India. Our first pieces are being added now. Please come back soon."
          }
          image=""
          links={
            newest.length
              ? [
                  { label: "See everything", link: "/shop" },
                  { label: "See what is new", link: "/shop?sort=newest" },
                ]
              : []
          }
        />
        <Facts />
        {shop.categories.filter((c) => !c.parent_id && c.products > 0).length > 1 && (
          <Kinds shop={shop} title="Shop by category" />
        )}
        {newest.length > 0 && <Row title="New in the shop" href="/shop?sort=newest" products={newest} />}
        <section className="s-story">
          <div className="s-in">
            <Arch house={NECKLACE} />
            <div>
              <h2>Rubies, pearls and gold from Thanjavur</h2>
              <p>
                This necklace was made in Tamil Nadu in the 1800s, and jewellers there still work in the same forms. It
                belongs to a museum. The pieces we sell come from workshops of today.
              </p>
            </div>
          </div>
        </section>
      </>
    );
  return sections.flatMap((s, i) => {
    if (s.kind === "banner")
      return [
        <Hero
          key={s.id}
          first={!i}
          title={s.title}
          text={s.text}
          image={s.image}
          links={s.button && s.link ? [{ label: s.button, link: s.link }] : []}
        />,
        ...(i ? [] : [<Facts key="facts" />]),
      ];
    // A page has one main heading. When no banner opens it, the name of the shop is that heading.
    const name = i
      ? []
      : [
          <h1 key="name" className="s-unseen">
            {shop.name}
          </h1>,
        ];
    if (s.kind === "categories") return [...name, <Kinds key={s.id} shop={shop} title={s.title} />];
    if (s.kind === "text")
      return [
        ...name,
        s.image ? (
          <section key={s.id} className="s-story">
            <div className="s-in">
              <Arch image={s.image} house={NECKLACE} />
              <div>
                <h2>{s.title}</h2>
                {s.text && <p className="pre">{s.text}</p>}
                {s.button && s.link && (
                  <Link className="btn s-light" href={s.link}>
                    {s.button}
                  </Link>
                )}
              </div>
            </div>
          </section>
        ) : (
          <section key={s.id} className="s-in s-part s-say">
            <h2>{s.title}</h2>
            {s.text && <p className="pre">{s.text}</p>}
            {s.button && s.link && <Link href={s.link}>{s.button}</Link>}
          </section>
        ),
      ];
    return [
      ...name,
      <Row
        key={s.id}
        title={s.title}
        href={s.kind === "collection" ? `/collections/${s.collection}` : "/shop"}
        products={s.products}
      />,
    ];
  });
}
