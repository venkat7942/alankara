import { z } from "zod";

const optional = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);
const url = z.string().trim().url();
export const isLocal = (address: string) =>
  URL.canParse(address) && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname);
const schema = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: url,
    SUPABASE_SECRET_KEY: z.string().min(10),
    DATABASE_URL: z.string().startsWith("postgres"),
    /** Where the screens are, for links in emails. */
    APP_URL: url.transform((v) => v.replace(/\/+$/, "")),
    /** This API's own public address, for Shopify and other systems. */
    API_URL: url.transform((v) => v.replace(/\/+$/, "")),
    CRON_SECRET: optional.refine((v) => !v || v.length >= 16, "must be at least 16 characters"),
    SHOPIFY_SHOP: optional.refine(
      (v) => !v || /^[a-z0-9-]+\.myshopify\.com$/.test(v),
      "must look like your-store.myshopify.com",
    ),
    SHOPIFY_CLIENT_ID: optional,
    SHOPIFY_CLIENT_SECRET: optional,
    /** Private token of the Headless channel. It lets our website open a Shopify checkout. */
    SHOPIFY_STOREFRONT_TOKEN: optional,
    SHOPIFY_API_VERSION: optional.transform((v) => v ?? "2026-10"),
    BOOKS_EVENTS_URL: optional,
    BOOKS_SIGNING_SECRET: optional,
    SHIPPO_API_TOKEN: optional,
    RESEND_API_KEY: optional,
    EMAIL_FROM: optional,
    AI_ENABLED: optional.transform((v) => v?.toLowerCase() === "true"),
    AI_PROVIDER: optional.transform((v) => (v ?? "anthropic").toLowerCase()),
    AI_MODEL: optional.transform((v) => v ?? "claude-opus-5-6"),
    AI_API_KEY: optional,
    AI_URL: optional.pipe(z.url().optional()),
    BUSINESS_TIMEZONE: optional.transform((v) => v ?? "America/Phoenix"),
    /** Only the automated tests set this: a local server that plays the providers. Refused in production. */
    TEST_PROVIDER_URL: optional,
    /** Set by `npm run dev:hosted` only. Without it, development refuses a database that is not on this computer. */
    USE_HOSTED_DATABASE: optional,
  })
  .superRefine((v, ctx) => {
    if (v.TEST_PROVIDER_URL && process.env.VERCEL)
      ctx.addIssue({ code: "custom", path: ["TEST_PROVIDER_URL"], message: "must not be set on Vercel" });
    if (process.env.NODE_ENV === "development" && !v.USE_HOSTED_DATABASE && !isLocal(v.DATABASE_URL))
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "is not on this computer. Use npm run dev for a private database, or npm run dev:hosted on purpose",
      });
  });
export type Env = z.infer<typeof schema>;

let cached: Env | undefined;
/** Reads and checks the environment once. Errors name the variable, never its value. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success)
    throw new Error(
      `Environment is not set up: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
    );
  return (cached = parsed.data);
}

export const connected: Record<"shopify" | "checkout" | "books" | "shipping" | "email" | "ai", () => boolean> = {
  shopify: () => Boolean(env().SHOPIFY_SHOP && env().SHOPIFY_CLIENT_ID && env().SHOPIFY_CLIENT_SECRET),
  /** Customers can pay through Shopify from our own website. */
  checkout: () => Boolean(connected.shopify() && env().SHOPIFY_STOREFRONT_TOKEN),
  books: () => Boolean(env().BOOKS_EVENTS_URL && env().BOOKS_SIGNING_SECRET),
  shipping: () => Boolean(env().SHIPPO_API_TOKEN),
  email: () => Boolean(env().RESEND_API_KEY && env().EMAIL_FROM),
  ai: () => Boolean(env().AI_ENABLED && env().AI_API_KEY),
};
/** Provider base address, replaced by the local test server in automated tests. */
export const providerUrl = (name: string, real: string) =>
  env().TEST_PROVIDER_URL ? `${env().TEST_PROVIDER_URL}/${name}` : real;
