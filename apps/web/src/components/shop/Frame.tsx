import Link from "next/link";
import type { ReactNode } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import Header from "./Header";
import Muggu, { strip } from "./Muggu";
import "./shop.css";

/** The website around a page. The admin's previews use the same one. */
export default function Frame({ shop: s, children }: { shop: Answer<"/site/shop">; children: ReactNode }) {
  // Until a menu is published, it leads to what there is.
  const mains = s.categories.filter((c) => !c.parent_id && c.products > 0),
    links = s.navigation.length
      ? s.navigation
      : mains.length
        ? [
            { label: "Everything", link: "/shop" },
            ...mains.slice(0, 6).map((c) => ({ label: c.name, link: `/shop/${c.slug}` })),
          ]
        : [];
  return (
    <div className="shop">
      <a href="#content" className="s-skip">
        Skip to the content
      </a>
      {s.practice && <p className="s-practice">Practice shop: sample goods, no real money, nothing is shipped.</p>}
      {s.announcement && (
        <p className="s-news">
          {s.announcement.link ? <Link href={s.announcement.link}>{s.announcement.text}</Link> : s.announcement.text}
        </p>
      )}
      <Header name={s.name} links={links} />
      <main id="content">{children}</main>
      <footer className="s-foot">
        <Muggu dots={strip(48)} line={0.07} className="s-band" />
        <div className="s-in">
          <div>
            <p className="s-brand">{s.name}</p>
            {s.footer.text && <p className="pre">{s.footer.text}</p>}
          </div>
          <nav aria-label="About and help">
            {s.footer.links.map((l) => (
              <Link key={l.link + l.label} href={l.link}>
                {l.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Contact and sign in">
            {s.email && <a href={`mailto:${s.email}`}>{s.email}</a>}
            {s.phone && <a href={`tel:${s.phone.replace(/[^+\d]/g, "")}`}>{s.phone}</a>}
            {s.footer.social.map((l) => (
              <a key={l.link} href={l.link} rel="noopener">
                {l.label}
              </a>
            ))}
            <Link href="/login">Sign in for staff and suppliers</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
