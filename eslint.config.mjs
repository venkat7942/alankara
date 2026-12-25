import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";
const config = [
  ...next,
  ...typescript,
  // Photos are private, short-lived links, which the image optimizer cannot cache.
  { rules: { "@next/next/no-img-element": "off" }, settings: { next: { rootDir: "apps/*/" } } },
  // `{ secret: _, ...rest }` is how a value is left out.
  {
    files: ["**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }] },
  },
  { ignores: ["**/.next/**", "**/node_modules/**", "**/next-env.d.ts", "apps/api/src/types/database.ts"] },
  {
    files: ["apps/api/src/{services,controllers}/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "TaggedTemplateExpression[tag.name='tx']", message: "SQL belongs in repositories." },
      ],
    },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}", "packages/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: "apps/api|@alankara/api|^postgres$", message: "Screens get everything through @/client/api." },
          ],
        },
      ],
    },
  },
];
export default config;
