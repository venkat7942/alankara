/** The screens and the API must use the same setting. */
export const timezone = () => process.env.BUSINESS_TIMEZONE?.trim() || "America/Phoenix";
/** A moment as a calendar date, such as 2026-12-31, in the business time zone. */
export const localDay = (at: Date = new Date()) => at.toLocaleDateString("en-CA", { timeZone: timezone() });
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400_000).toISOString().slice(0, 10);
/** The moment a calendar date starts in the business time zone. */
export function dayStart(day: string) {
  const utc = Date.parse(day),
    shift = (at: number) =>
      at - Date.parse(`${new Date(at).toLocaleString("sv-SE", { timeZone: timezone() }).replace(" ", "T")}Z`);
  // Twice, because the first guess can fall on the other side of a clock change.
  return new Date(utc + shift(utc + shift(utc)));
}
export const today = () => localDay();
export const daysAgo = (n: number) => addDays(today(), -n);
