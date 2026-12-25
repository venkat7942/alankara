"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import Icon from "./Icon";
import { whereIs, type Module, type Tab } from "./modules";

const links = (tabs: Tab[], open: Tab | undefined) =>
  tabs.map((t) => (
    <Link key={t.href} href={t.href} aria-current={t === open ? "page" : undefined}>
      {t.label}
    </Link>
  ));
export default function Shell({
  home,
  brand,
  modules,
  who,
  beside,
  children,
}: {
  home: string;
  brand: string;
  modules: Module[];
  who: string;
  /** Stands next to the page, such as the assistant. */
  beside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const path = usePathname(),
    at = whereIs(modules, path, home),
    frame = useRef<HTMLDivElement>(null);
  // On a phone the menus scroll sideways: bring the open one into view without moving the page.
  useEffect(() => {
    frame.current?.querySelectorAll<HTMLElement>("nav > [aria-current]").forEach((a) => {
      const row = a.parentElement!;
      row.scrollLeft = a.offsetLeft - row.offsetLeft - (row.clientWidth - a.clientWidth) / 2;
    });
  }, [path]);
  return (
    <div className="shell" ref={frame}>
      <aside className="side">
        <Link href={home} className="brand">
          {brand}
        </Link>
        <nav aria-label="Main">
          {modules.map((m) => (
            <Link key={m.label} href={m.tabs[0]!.href} aria-current={m === at?.module ? "page" : undefined}>
              {m.icon && <Icon name={m.icon} />}
              {m.label}
            </Link>
          ))}
        </nav>
        <form className="who" action="/auth/sign-out" method="post">
          <span>{who}</span>
          <br />
          <button>Sign out</button>
        </form>
      </aside>
      <main>
        <div className="zari" />
        <div className="main">
          {at && at.module.tabs.length > 1 && (
            <nav className="parts" aria-label={at.module.label}>
              {links(at.module.tabs, at.tab)}
            </nav>
          )}
          {at?.tab.pages && at.tab.pages.length > 1 && (
            <nav className="subparts" aria-label={at.tab.label}>
              {links(at.tab.pages, at.page)}
            </nav>
          )}
          {children}
        </div>
      </main>
      {beside}
    </div>
  );
}
