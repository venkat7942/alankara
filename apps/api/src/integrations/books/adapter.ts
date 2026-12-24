import { createHmac } from "node:crypto";
import { env, providerUrl } from "@/config/env";
import { call, ProviderError, type AccountingSystem } from "../types";

const endpoint = () =>
  env().TEST_PROVIDER_URL ? providerUrl("books", "") : env().BOOKS_EVENTS_URL!.replace(/\/+$/, "");
const sign = (text: string) => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", env().BOOKS_SIGNING_SECRET!).update(`${t}.${text}`).digest("hex")}`;
};

/** Follows docs/BOOKS_API.md, a proposed contract. An event counts as delivered only when Books answers with its own reference. */
export const books: AccountingSystem = {
  async send(event) {
    const body = JSON.stringify(event);
    const { body: answer } = await call(
      endpoint(),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": String(event.idempotency_key),
          "X-Alankara-Signature": sign(body),
        },
        body,
      },
      "Druthion Books",
    );
    if (typeof answer.reference !== "string" || !answer.reference)
      throw new ProviderError("Druthion Books answered, but without a reference, so delivery is not confirmed.");
    return { reference: answer.reference };
  },
  async lookup(eventId) {
    const path = `/${encodeURIComponent(eventId)}`;
    try {
      const { body } = await call(
        endpoint() + path,
        { headers: { "X-Alankara-Signature": sign(path) } },
        "Druthion Books",
      );
      return typeof body.reference === "string" ? { reference: body.reference } : null;
    } catch (e) {
      if (e instanceof ProviderError && e.message.includes("answered 404")) return null;
      throw e;
    }
  },
};
