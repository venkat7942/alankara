"use client";
/** One change sent from the browser. It never throws: the caller shows what went wrong. */
export type Sent<T = Record<string, never>> = {
  ok: boolean;
  status: number;
  data: T;
  code: string;
  message: string;
  problems: { path: string; message: string; step?: string }[];
};
export async function send<T = Record<string, never>>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Sent<T>> {
  try {
    const r = await fetch(`/api/v1${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
    const answer = await r.json().catch(() => ({}));
    return {
      ok: r.ok,
      status: r.status,
      data: answer.data,
      code: answer.error?.code ?? "",
      message:
        r.status === 401
          ? "You were signed out. Sign in again in another tab, then try again here."
          : (answer.error?.message ?? (r.ok ? "" : "Something went wrong. Try again.")),
      problems: Array.isArray(answer.error?.details) ? answer.error.details : [],
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: undefined as T,
      code: "offline",
      message: "The server could not be reached. Check your connection. What you typed is still here.",
      problems: [],
    };
  }
}
