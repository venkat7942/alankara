"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export default function Shell({
  home,
  brand,
  links,
  who,
  children,
}: {
  home: string;
  brand: string;
  links: [string, string][];
  who: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <div className="shell">
      <aside className="side">
        <Link href={home} className="brand">
          {brand}
        </Link>
        <nav aria-label="Main">
          {links.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={(href === home ? path === href : path.startsWith(href)) ? "page" : undefined}
            >
              {label}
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
        <div className="main">{children}</div>
      </main>
    </div>
  );
}
