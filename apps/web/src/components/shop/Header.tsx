"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSaved } from "./saved";

type Go = { label: string; link: string };
export default function Header({ name, links }: { name: string; links: Go[] }) {
  const { cart, wishlist } = useSaved(),
    count = cart.reduce((n, l) => n + l.quantity, 0),
    path = usePathname(),
    menu = useRef<HTMLDialogElement>(null);
  useEffect(() => menu.current?.close(), [path]);
  const items = links.map((l) => (
    <Link key={l.link + l.label} href={l.link} aria-current={path === l.link ? "page" : undefined}>
      {l.label}
    </Link>
  ));
  return (
    <header className="s-head">
      <div className="s-in">
        <button type="button" className="s-menu" onClick={() => menu.current?.showModal()}>
          Menu
        </button>
        <Link href="/" className="s-brand">
          {name}
        </Link>
        <nav aria-label="Shop" className="s-nav">
          {items}
        </nav>
        <form action="/search" role="search" className="s-find">
          <input type="search" name="q" aria-label="Search products" placeholder="Search" />
        </form>
        <nav aria-label="Yours" className="s-mine">
          <Link href="/wishlist" className="s-wide">
            Wishlist{wishlist.length ? ` (${wishlist.length})` : ""}
          </Link>
          <Link href="/cart">
            <b>Cart{count ? ` (${count})` : ""}</b>
          </Link>
        </nav>
      </div>
      <dialog ref={menu} className="s-drawer" aria-label="Menu">
        <div className="row between">
          <span className="s-brand">{name}</span>
          <button type="button" className="btn plain" onClick={() => menu.current?.close()}>
            Close
          </button>
        </div>
        <nav aria-label="Menu">
          {items}
          <Link href="/wishlist">Wishlist{wishlist.length ? ` (${wishlist.length})` : ""}</Link>
          <Link href="/track">Track an order</Link>
        </nav>
      </dialog>
    </header>
  );
}
