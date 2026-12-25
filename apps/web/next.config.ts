import { headers } from "@alankara/shared/utilities/headers";
import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1"],
  transpilePackages: ["@alankara/shared"],
  headers,
  async redirects() {
    return [
      { source: "/", destination: "/admin", permanent: false },
      { source: "/admin/logistics", destination: "/admin/logistics/book", permanent: false },
      // The queue used to be on the Shopify page itself.
      {
        source: "/admin/shopify",
        has: [{ type: "query", key: "queue" }],
        destination: "/admin/shopify/messages",
        permanent: false,
      },
    ];
  },
};
export default config;
