import type { MetadataRoute } from "next";
import { origin, shop } from "@/client/site";
export const dynamic = "force-dynamic";
export default async function robots(): Promise<MetadataRoute.Robots> {
  const [url, s] = await Promise.all([origin(), shop()]);
  if (s.practice) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/supplier", "/api/", "/login", "/password", "/cart", "/checkout", "/orders/"],
    },
    sitemap: `${url}/sitemap.xml`,
  };
}
