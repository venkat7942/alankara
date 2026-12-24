import { headers } from "@alankara/shared/utilities/headers";
import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@alankara/shared"],
  poweredByHeader: false,
  serverExternalPackages: ["postgres"],
  outputFileTracingIncludes: { "/api/v1/[...path]": ["./assets/*.ttf"] },
  headers,
};
export default config;
