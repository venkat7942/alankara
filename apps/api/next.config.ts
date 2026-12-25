import { headers } from "@alankara/shared/utilities/headers";
import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@alankara/shared"],
  poweredByHeader: false,
  serverExternalPackages: ["postgres"],
  outputFileTracingIncludes: { "/api/v1/[...path]": ["./assets/*.ttf"] },
  headers,
  // Vercel installs only what this app lists for itself, so the build leaves out the tests. `npm run typecheck` covers them.
  typescript: { tsconfigPath: "tsconfig.build.json" },
};
export default config;
