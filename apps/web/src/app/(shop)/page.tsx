import type { Metadata } from "next";
import { origin, shop, site } from "@/client/site";
import Data from "@/components/shop/Data";
import Home from "@/components/shop/Home";
export const metadata: Metadata = { alternates: { canonical: "/" } };
export default async function HomePage() {
  const [s, { sections }, url] = await Promise.all([shop(), site("/site/home"), origin()]),
    newest = sections.length ? [] : (await site("/site/catalog", "", "sort=newest")).products;
  return (
    <>
      <Data
        value={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: s.name,
          url,
          ...(s.email && { email: s.email }),
          ...(s.phone && { telephone: s.phone }),
          ...(s.footer.social.length && { sameAs: s.footer.social.map((x) => x.link) }),
        }}
      />
      <Home shop={s} sections={sections} newest={newest} />
    </>
  );
}
