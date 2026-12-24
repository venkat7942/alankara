import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";
const config = [
  ...next,
  ...typescript,
  // Photos are private, short-lived links, which the image optimizer cannot cache.
  { rules: { "@next/next/no-img-element": "off" } },
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "src/types/database.ts"] },
  {
    files: ["src/services/**/*.ts", "src/app/**/*.tsx", "src/controllers/**/*.ts", "src/components/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "TaggedTemplateExpression[tag.name='tx']", message: "SQL belongs in repositories." },
      ],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}"],
    ignores: ["src/app/api/**", "src/app/auth/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/repositories/*", "@/services/*", "@/integrations/*", "@/middleware/*", "@/config/*"],
              message: "Screens get everything through @/client/api.",
            },
          ],
        },
      ],
    },
  },
];
export default config;
