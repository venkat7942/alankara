import { env } from "@/config/env";
/** A moment as a calendar date, such as 2026-12-31, in the business time zone. */
export const localDay = (at: Date = new Date()) =>
  at.toLocaleDateString("en-CA", { timeZone: env().BUSINESS_TIMEZONE });
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400_000).toISOString().slice(0, 10);
export const today = () => localDay();
export const daysAgo = (n: number) => addDays(today(), -n);
