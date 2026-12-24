import { invalid } from "./errors";

const RATE_SCALE = 100_000_000n;
/** Rounds half away from zero. */
function divide(n: bigint, d: bigint): bigint {
  const negative = n < 0n !== d < 0n;
  const a = n < 0n ? -n : n,
    b = d < 0n ? -d : d;
  const q = (a * 2n + b) / (b * 2n);
  return negative ? -q : q;
}
function rateToInt(rate: string | number): bigint {
  const text = typeof rate === "number" ? rate.toFixed(8) : rate;
  if (!/^\d+(\.\d+)?$/.test(text)) throw invalid("The exchange rate is not a number.");
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole!) * RATE_SCALE + BigInt(fraction.padEnd(8, "0").slice(0, 8));
}
/** Converts minor units of a currency (with `digits` decimals) into US cents, exactly. */
export function toUsdMinor(amountMinor: number, rate: string | number, digits = 2): number {
  return Number(divide(BigInt(amountMinor) * rateToInt(rate) * 100n, RATE_SCALE * 10n ** BigInt(digits)));
}
/** Splits a total by weights so the parts always add up to exactly the total. */
export function allocate(total: number, weights: number[]): number[] {
  const w = weights.map((x) => BigInt(Math.round(x)));
  const sum = w.reduce((a, b) => a + b, 0n);
  if (sum <= 0n || w.some((x) => x < 0n))
    throw invalid("There is nothing to share this cost by. Check the weights or choose another method.");
  const t = BigInt(total);
  const parts = w.map((x) => ({ share: (t * x) / sum, rest: (t * x) % sum }));
  let left = t - parts.reduce((a, p) => a + p.share, 0n);
  const order = parts
    .map((p, i) => ({ i, rest: p.rest }))
    .sort((a, b) => (b.rest > a.rest ? 1 : b.rest < a.rest ? -1 : a.i - b.i));
  for (const { i } of order) {
    if (left <= 0n) break;
    parts[i]!.share += 1n;
    left -= 1n;
  }
  return parts.map((p) => Number(p.share));
}
export const unitCost = (totalMinor: number, quantity: number) =>
  (Math.round((totalMinor * 10000) / quantity) / 10000).toFixed(4);
export const percentOf = (amount: number, bp: number) => Number(divide(BigInt(amount) * BigInt(bp), 10000n));
/** "12.50" from a provider becomes 1250. Refuses anything that is not a plain decimal. */
export function parseDecimal(text: string, digits = 2): number {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!m) throw invalid(`Not an amount: ${text}`);
  const value = Number(divide(BigInt(m[2]! + (m[3] ?? "").padEnd(digits + 1, "0").slice(0, digits + 1)), 10n));
  return m[1] ? -value : value;
}
export const toDecimal = (minor: number, digits = 2) =>
  `${minor < 0 ? "-" : ""}${(Math.abs(minor) / 10 ** digits).toFixed(digits)}`;
export function formatMoney(minor: number | null | undefined, currency = "USD"): string {
  if (minor == null) return "";
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency }).format(
    minor / 100,
  );
}
