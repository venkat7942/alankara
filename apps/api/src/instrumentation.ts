/** Checks the settings when the API starts, so a wrong database is refused before the first request. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "development") return;
  const { env } = await import("@/config/env");
  env();
}
