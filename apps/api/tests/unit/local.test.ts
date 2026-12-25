import { expect, test, vi } from "vitest";
import { isLocal } from "@/config/env";
test("only a database on this computer counts as local", () => {
  for (const x of ["postgres://a:b@localhost:5432/x", "postgresql://a@127.0.0.1/x", "postgres://a@[::1]:1/x"])
    expect(isLocal(x)).toBe(true);
  for (const x of [
    "postgresql://postgres.abc:pw@aws-0-us-west-1.pooler.supabase.com:6543/postgres",
    "postgres://a:localhost@db.example.com/x",
    "postgres://localhost.example.com/x",
    "nonsense",
  ])
    expect(isLocal(x)).toBe(false);
});
test("development refuses a remote database unless it was asked for by name", async () => {
  const before = { ...process.env };
  Object.assign(process.env, {
    NODE_ENV: "development",
    DATABASE_URL: "postgres://u:p@db.example.com/x",
    NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_test_key",
    APP_URL: "http://localhost:3000",
    API_URL: "http://localhost:4000",
    USE_HOSTED_DATABASE: "",
  });
  vi.resetModules();
  expect((await import("@/config/env")).env).toThrow(/not on this computer/);
  process.env.USE_HOSTED_DATABASE = "yes";
  vi.resetModules();
  expect((await import("@/config/env")).env().DATABASE_URL).toContain("db.example.com");
  process.env = before;
});
