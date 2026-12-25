import type { Metadata } from "next";
import { shop, site } from "@/client/site";
import Prose from "@/components/shop/Prose";
type Props = { params: Promise<{ key: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params,
    p = await site("/site/pages/:key", key);
  return { title: p.title, description: p.body.slice(0, 160), alternates: { canonical: `/pages/${key}` } };
}
export default async function TextPage({ params }: Props) {
  const { key } = await params,
    [p, s] = await Promise.all([site("/site/pages/:key", key), shop()]);
  return (
    <div className="s-in s-page">
      <h1>{p.title}</h1>
      <Prose text={p.body} />
      {key === "contact" && (
        <p className="row">
          {s.email && <a href={`mailto:${s.email}`}>{s.email}</a>}
          {s.phone && <a href={`tel:${s.phone.replace(/[^+\d]/g, "")}`}>{s.phone}</a>}
        </p>
      )}
    </div>
  );
}
