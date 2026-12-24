import { env, providerUrl } from "@/config/env";
import { call, ProviderError, type EmailProvider } from "../types";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const resend: EmailProvider = {
  async send(m) {
    const html = `<div style="font-family:sans-serif;max-width:560px;margin:auto;color:#22142a;line-height:1.5">${m.paragraphs
      .filter(Boolean)
      .map((p) => `<p>${esc(p)}</p>`)
      .join(
        "",
      )}${m.link ? `<p><a href="${esc(m.link.url)}" style="background:#45133f;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">${esc(m.link.label)}</a></p><p style="font-size:13px">${esc(m.link.url)}</p>` : ""}</div>`;
    const { body } = await call(
      providerUrl("resend", "https://api.resend.com") + "/emails",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env().RESEND_API_KEY}`,
          "Idempotency-Key": m.key.slice(0, 256),
        },
        body: JSON.stringify({
          from: env().EMAIL_FROM,
          to: [m.to],
          subject: m.subject,
          html,
          text: [...m.paragraphs, m.link?.url].filter(Boolean).join("\n\n"),
        }),
      },
      "Email",
    );
    if (typeof body.id !== "string") throw new ProviderError("The email service did not confirm the message.");
    return { reference: body.id };
  },
};
