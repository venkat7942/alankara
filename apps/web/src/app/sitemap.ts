import type { MetadataRoute } from "next";
import { origin, shop, site } from "@/client/site";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [url, s, rows] = await Promise.all([origin(), shop(), site("/site/sitemap")]);
  if (s.practice) return [];
  return [
    { url },
    ...rows.categories.map((x) => ({ url: `${url}/shop/${x}` })),
    ...rows.collections.map((x) => ({ url: `${url}/collections/${x}` })),
    ...rows.products.map((x) => ({ url: `${url}/products/${x.slug}`, lastModified: x.updated })),
    ...rows.pages.map((x) => ({ url: `${url}/pages/${x}` })),
  ];
}
