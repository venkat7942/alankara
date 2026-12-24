import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@alankara/shared"],
  poweredByHeader: false,
  serverExternalPackages: ["postgres"],
  outputFileTracingIncludes: { "/api/v1/[...path]": ["./assets/*.ttf"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default config;
