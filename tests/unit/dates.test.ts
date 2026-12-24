import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, daysAgo, localDay, today } from "@/utilities/dates";

describe("dates", () => {
  beforeAll(() => {
    for (const [k, v] of Object.entries({
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost:1",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      SUPABASE_SECRET_KEY: "sb_secret_test_key",
      DATABASE_URL: "postgres://localhost/x",
      APP_URL: "http://localhost:3000",
      BUSINESS_TIMEZONE: "America/Phoenix",
    }))
      vi.stubEnv(k, v);
    // 6:30 in the evening of 31 December in Phoenix, already January in UTC.
    vi.useFakeTimers({ now: new Date("2027-01-01T01:30:00Z") });
  });
  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  it("today is the business date in the evening, not the UTC date", () => {
    expect(today()).toBe("2026-12-31");
    expect(daysAgo(29)).toBe("2026-12-02");
    expect(localDay(new Date("2027-01-01T07:00:00Z"))).toBe("2027-01-01");
  });
  it("adds days across months and leap years", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
});
