import type { Pdf } from "@/services/documents";
export const pdf = (p: Pdf) =>
  new Response(p.bytes as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${p.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
export const csvFile = (name: string, text: string) =>
  new Response(text, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
