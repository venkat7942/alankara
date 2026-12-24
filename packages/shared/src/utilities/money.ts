export function formatMoney(minor: number | null | undefined, currency = "USD"): string {
  if (minor == null) return "";
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency }).format(
    minor / 100,
  );
}
