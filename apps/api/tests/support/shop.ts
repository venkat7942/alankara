import sharp from "sharp";
import { handle } from "@/middleware/handler";
import type { Actor } from "@alankara/shared/types/actor";
import type { World } from "./setup";

/** Requests as the browser sends them, and a product that is ready to publish. */
export function shopTools(w: () => World) {
  async function call(actor: Actor | null, method: string, path: string, body?: object) {
    const url = new URL(`http://localhost:3000/api/v1${path}`);
    const r = await handle(
      new Request(url, {
        method,
        headers: { ...(actor && { Authorization: "Bearer test" }), "content-type": "application/json" },
        body: body && JSON.stringify(body),
      }),
      url.pathname.split("/").slice(3),
      async () => actor,
    );
    const answer = await r.json();
    // The tests read deep into many shapes.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: r.status, data: answer.data as any, error: answer.error };
  }
  const boss = async (method: string, path: string, body?: object) => {
    const r = await call(w().boss, method, path, body);
    if (r.error) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.error)}`);
    return r.data;
  };
  const category = async (slug: string) =>
    (await w().sql`select id from categories where slug = ${slug}`)[0]!.id as string;
  async function photo(productId: string, color = "#a03") {
    const body = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: color } })
      .jpeg()
      .toBuffer();
    const path = `internal/${crypto.randomUUID()}.jpg`;
    w().providers.files.set(path, { body, type: "image/jpeg" });
    const [d] = await w()
      .sql`insert into documents (owner_type, owner_id, kind, filename, mime, size_bytes, path, uploaded) values ('product', ${productId}, 'photo', 'front.jpg', 'image/jpeg', ${body.length}, ${path}, true) returning id`;
    return d!.id as string;
  }
  /** A saree in green (10) and pink (5), complete and ready to publish. */
  async function ready(name: string) {
    const { id } = await boss("POST", "/products/drafts", { name, category_id: await category("sarees") });
    await boss("PUT", `/products/${id}/draft`, {
      description: "Soft silk with a woven border.",
      compliance_status: "cleared",
      details: { fabric: "silk", border: "Zari", blouse_piece: true },
    });
    await photo(id);
    await boss("POST", `/products/${id}/variants/generate`, { combinations: [{ color: "green" }, { color: "pink" }] });
    const d = await boss("GET", `/products/${id}/draft`);
    const [green, pink] = ["green", "pink"].map((c) =>
      d.variants.find((v: { attributes: object }) => (v.attributes as { color: string }).color === c),
    );
    await boss("PUT", `/products/${id}/variants`, {
      variants: [
        { id: green.id, weight_g: 700, price_minor: 7999 },
        { id: pink.id, weight_g: 700, price_minor: 8499 },
      ],
    });
    await boss("POST", `/products/${id}/opening-stock`, {
      idempotency_key: `open-${id}`,
      bin_id: w().bin,
      in_books: true,
      lines: [
        { variant_id: green.id, quantity: 10, unit_cost_minor: 4200 },
        { variant_id: pink.id, quantity: 5, unit_cost_minor: 4200 },
      ],
    });
    return { id: id as string, green: green.id as string, pink: pink.id as string };
  }
  const publish = (id: string, mode = "sell") =>
    boss("POST", `/products/${id}/approve-and-publish`, { mode, note: "" });
  return { call, boss, category, photo, ready, publish };
}
