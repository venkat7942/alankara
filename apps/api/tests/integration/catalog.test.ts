import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { handle } from "@/middleware/handler";
import { readPublic } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { world, type World } from "../support/setup";

// Next runs this after the answer was sent. There is no such moment in a test.
vi.mock("next/server", () => ({ after: () => undefined }));

let w: World;
beforeAll(async () => {
  w = await world("alankara_catalog");
  await w.sql`update businesses set is_demo = true`;
  // The practice checkout is used when Shopify is not connected.
  const { env } = await import("@/config/env");
  Object.assign(env(), { SHOPIFY_SHOP: undefined });
});
afterAll(() => w?.stop());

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
  const r = await call(w.boss, method, path, body);
  if (r.error) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.error)}`);
  return r.data;
};
const category = async (slug: string) => (await w.sql`select id from categories where slug = ${slug}`)[0]!.id as string;
async function photo(productId: string, color = "#a03") {
  const body = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
  const path = `internal/${crypto.randomUUID()}.jpg`;
  w.providers.files.set(path, { body, type: "image/jpeg" });
  const [d] =
    await w.sql`insert into documents (owner_type, owner_id, kind, filename, mime, size_bytes, path, uploaded) values ('product', ${productId}, 'photo', 'front.jpg', 'image/jpeg', ${body.length}, ${path}, true) returning id`;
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
    bin_id: w.bin,
    in_books: true,
    lines: [
      { variant_id: green.id, quantity: 10, unit_cost_minor: 4200 },
      { variant_id: pink.id, quantity: 5, unit_cost_minor: 4200 },
    ],
  });
  return { id: id as string, green: green.id as string, pink: pink.id as string };
}
const publish = (id: string, mode = "sell") => boss("POST", `/products/${id}/approve-and-publish`, { mode, note: "" });
const slugs = async (query = "") =>
  (await call(null, "GET", `/site/catalog${query}`)).data.products.map((p: { slug: string }) => p.slug);

it("a new draft says what is missing, and cannot be published", async () => {
  const { id } = await boss("POST", "/products/drafts", { name: "Bare" });
  const d = await boss("GET", `/products/${id}/draft`);
  const state = (key: string) => d.review.steps.find((s: { key: string }) => s.key === key).state;
  expect([state("category"), state("options"), state("price")]).toEqual(["not_started", "blocked", "blocked"]);
  expect(d.review.steps.find((s: { key: string }) => s.key === "options").reason).toContain("category");
  const r = await call(w.boss, "POST", `/products/${id}/approve-and-publish`, { mode: "sell", note: "" });
  expect(r.status).toBe(422);
  expect(r.error.details.map((x: { path: string }) => x.path)).toEqual(
    expect.arrayContaining(["category_id", "description", "photos", "variants", "compliance_status"]),
  );
});
it("Emerald Silk Saree goes from draft to the website, with both events in the history", async () => {
  const p = await ready("Emerald Silk Saree");
  expect((await call(null, "GET", "/site/products/emerald-silk-saree")).status).toBe(404);
  const review = (await boss("GET", `/products/${p.id}/draft`)).review;
  expect(review.blockers).toBe(0);
  await publish(p.id);
  const seen = (await call(null, "GET", "/site/products/emerald-silk-saree")).data;
  expect(seen).toMatchObject({
    name: "Emerald Silk Saree",
    crumbs: [{ name: "Women's Ethnic Wear" }, { name: "Sarees" }],
  });
  expect(seen.variants.map((v: { price_minor: number; buy: string }) => [v.price_minor, v.buy])).toEqual([
    [7999, "ok"],
    [8499, "ok"],
  ]);
  expect(seen.options[0]).toMatchObject({ key: "color", label: "Color" });
  expect(seen.facts.find((f: { key: string }) => f.key === "fabric").text).toBe("Silk");
  expect(
    w.providers.files.get(
      `media/products/${p.id}/${(await w.sql`select document_id from product_images where product_id = ${p.id}`)[0]!.document_id}-480.webp`,
    )?.type,
  ).toBe("image/webp");
  const events =
    await w.sql`select action from audit_events where entity_id = ${p.id} and action in ('product.approved', 'product.website_published') order by id`;
  expect(events.map((e) => e.action)).toEqual(["product.approved", "product.website_published"]);
  for (const q of [
    "?category=sarees",
    "?category=womens-ethnic-wear",
    "?q=emerald",
    "?f.color=green",
    "?f.color=green,blue&f.fabric=silk",
  ])
    expect(await slugs(q), q).toContain("emerald-silk-saree");
  expect(await slugs("?f.color=blue")).not.toContain("emerald-silk-saree");
});
it("a visitor never receives a cost, a supplier, a margin or a note", async () => {
  const text = JSON.stringify([
    (await call(null, "GET", "/site/products/emerald-silk-saree")).data,
    (await call(null, "GET", "/site/catalog")).data,
    (await call(null, "GET", "/site/home")).data,
    (await call(null, "GET", "/site/shop")).data,
  ]);
  expect(text).not.toMatch(/cost|supplier|margin|compliance|min_price|safety|on_hand|hs_code|4200/i);
});
it("the website's database role can read published views and nothing else", async () => {
  await expect(readPublic((tx) => tx`select * from products`)).rejects.toThrow(/permission denied/);
  await expect(readPublic((tx) => tx`select * from publications`)).rejects.toThrow(/permission denied/);
  expect((await readPublic((tx) => tx`select id from site.products`)).length).toBeGreaterThan(0);
});
it("changes to a published product stay private until they are published, and can be discarded", async () => {
  const p = await ready("Rose Saree");
  await publish(p.id);
  await boss("PUT", `/products/${p.id}/draft`, { short_description: "New words" });
  await boss("PUT", `/products/${p.id}/variants`, { variants: [{ id: p.green, price_minor: 6999 }] });
  const d = await boss("GET", `/products/${p.id}/draft`);
  expect(d.changed).toBe(true);
  expect(d.changes.map((c: { label: string }) => c.label)).toEqual(["Short description", "Options and prices"]);
  const now = async () => (await call(null, "GET", "/site/products/rose-saree")).data;
  expect((await now()).short).toBe("");
  expect((await now()).variants[0].price_minor).toBe(7999);
  await boss("POST", `/products/${p.id}/discard-changes`);
  expect(await boss("GET", `/products/${p.id}/draft`)).toMatchObject({
    changed: false,
    product: { short_description: "" },
  });
  await boss("PUT", `/products/${p.id}/draft`, { short_description: "Second words" });
  await boss("POST", `/products/${p.id}/publish-changes`, { note: "" });
  expect((await now()).short).toBe("Second words");
  // Publishing again without a change makes no new version.
  await boss("POST", `/products/${p.id}/publish-changes`, { note: "" });
  expect((await boss("GET", `/products/${p.id}/versions`)).map((v: { version: number }) => v.version)).toEqual([2, 1]);
  await boss("POST", `/products/${p.id}/versions/1/restore`);
  expect((await now()).short).toBe("Second words");
  await boss("POST", `/products/${p.id}/publish-changes`, { note: "Back" });
  expect((await now()).short).toBe("");
});
it("a second tab cannot silently undo the first", async () => {
  const p = await ready("Two tabs");
  const at = (await boss("GET", `/products/${p.id}/draft`)).product.updated_at;
  await boss("PUT", `/products/${p.id}/draft`, { brand: "First", expected_updated_at: at });
  const r = await call(w.boss, "PUT", `/products/${p.id}/draft`, { brand: "Second", expected_updated_at: at });
  expect([r.status, r.error.code]).toEqual([409, "changed_elsewhere"]);
  expect((await boss("GET", `/products/${p.id}/draft`)).product.brand).toBe("First");
});
it("a changed web address keeps working, and two products cannot share one", async () => {
  const p = await ready("Old name");
  await publish(p.id);
  await boss("PUT", `/products/${p.id}/draft`, { slug: "new-name" });
  await boss("POST", `/products/${p.id}/publish-changes`, { note: "" });
  expect((await call(null, "GET", "/site/products/old-name")).data).toEqual({ moved_to: "/products/new-name" });
  expect((await call(w.boss, "PUT", `/products/${p.id}/draft`, { slug: "emerald-silk-saree" })).status).toBe(422);
});
it("a price below the lowest needs a reason, and a sale must be lower", async () => {
  const p = await ready("Lowest");
  await boss("PUT", `/products/${p.id}/variants`, { variants: [{ id: p.green, min_price_minor: 7000 }] });
  const set = (v: object) => call(w.boss, "PUT", `/products/${p.id}/variants`, { variants: [{ id: p.green, ...v }] });
  expect((await set({ price_minor: 6000 })).status).toBe(422);
  expect((await set({ sale_price_minor: 9000 })).status).toBe(422);
  expect((await set({ price_minor: 6000, price_reason: "Last piece of a set" })).error).toBeUndefined();
  const [h] =
    await w.sql`select price_minor, reason from price_history where variant_id = ${p.green} order by id desc limit 1`;
  expect(h).toMatchObject({ price_minor: 6000, reason: "Last piece of a set" });
});
it("without a checkout a product can only be Coming Soon", async () => {
  const p = await ready("No checkout");
  await w.sql`update businesses set is_demo = false`;
  try {
    const r = await call(w.boss, "POST", `/products/${p.id}/approve-and-publish`, { mode: "sell", note: "" });
    expect(r.error.details[0]).toMatchObject({ path: "site_mode" });
    await publish(p.id, "coming_soon");
    expect((await call(null, "GET", "/site/products/no-checkout")).data.variants[0].buy).toBe("coming_soon");
    expect((await call(null, "GET", "/site/products/emerald-silk-saree")).data.variants[0].buy).toBe("no_checkout");
  } finally {
    await w.sql`update businesses set is_demo = true`;
  }
});
it("a duplicate leaves out what belongs to the original", async () => {
  const p = await ready("Original");
  await publish(p.id);
  const c = await boss("POST", `/products/${p.id}/copies`, { name: "Copy" });
  const d = await boss("GET", `/products/${c.id}/draft`);
  expect(d.product).toMatchObject({
    name: "Copy",
    slug: "copy",
    web_status: "draft",
    published_at: null,
    status: "draft",
  });
  expect(d.product.details.fabric).toBe("silk");
  expect(d.photos).toHaveLength(1);
  expect(d.live).toBeNull();
  const old = (await boss("GET", `/products/${p.id}/draft`)).variants.map((v: { sku: string }) => v.sku);
  for (const v of d.variants) {
    expect(old).not.toContain(v.sku);
    expect(v).toMatchObject({ on_hand: 0, price_minor: null, barcode: null });
  }
});
it("unpublishing takes the page and the public photos away, and keeps the originals", async () => {
  const p = await ready("Going away");
  await publish(p.id);
  const files = () => [...w.providers.files.keys()].filter((k) => k.includes(p.id));
  expect(files().length).toBe(3);
  await boss("POST", `/products/${p.id}/unpublish`, { note: "" });
  expect(files()).toEqual([]);
  expect((await call(null, "GET", "/site/products/going-away")).status).toBe(404);
  await publish(p.id);
  expect(files().length).toBe(3);
});
it("opening stock is counted once and can stay out of the books", async () => {
  const p = await ready("Counted");
  const again = {
    idempotency_key: `open-${p.id}`,
    bin_id: w.bin,
    in_books: true,
    lines: [{ variant_id: p.green, quantity: 10, unit_cost_minor: 4200 }],
  };
  expect((await boss("POST", `/products/${p.id}/opening-stock`, again)).repeated).toBe(true);
  const [s] = await w.sql`select on_hand from variant_stock where variant_id = ${p.green}`;
  expect(s!.on_hand).toBe(10);
  expect((await w.sql`select 1 from financial_events where source_id = ${p.green}`).length).toBe(0);
});
it("safety stock is not for sale, and sold out follows the setting", async () => {
  const p = await ready("Kept back");
  await boss("PUT", `/products/${p.id}/variants`, {
    variants: [
      { id: p.green, safety_stock: 8 },
      { id: p.pink, safety_stock: 5 },
    ],
  });
  await publish(p.id);
  const v = (await call(null, "GET", "/site/products/kept-back")).data.variants;
  expect(v.map((x: { buy: string; left: number; most: number }) => [x.buy, x.left, x.most])).toEqual([
    ["ok", 2, 2],
    ["sold_out", null, 0],
  ]);
  await boss("PUT", `/products/${p.id}/variants`, { variants: [{ id: p.green, safety_stock: 10 }] });
  expect((await slugs()).at(-1)).toBe("kept-back");
  await boss("PUT", `/products/${p.id}/draft`, { sold_out: "hide" });
  expect(await slugs()).not.toContain("kept-back");
});
it("a new field appears for its category, and a used choice survives being switched off", async () => {
  const saree = await category("sarees");
  const field = await boss("POST", "/config/fields", {
    entity: "product",
    label: "Weave origin",
    kind: "choice",
    categories: [{ category_id: saree, required: true }],
    show_as_filter: true,
  });
  await boss("POST", `/config/fields/${field.id}/choices`, { label: "Kanchi" });
  const choice = (await boss("GET", "/config/product")).fields.find((f: { id: string }) => f.id === field.id)
    .choices[0];
  const p = await ready("Woven");
  const open = (await boss("GET", `/products/${p.id}/draft`)).review.checks.filter(
    (c: { ok: boolean; severity: string }) => !c.ok && c.severity === "blocker",
  );
  expect(open.map((c: { label: string }) => c.label)).toEqual(["Weave origin"]);
  await boss("PUT", `/products/${p.id}/draft`, { details: { weave_origin: "kanchi" } });
  await boss("PUT", `/config/fields/${field.id}/choices/${choice.id}`, { label: "Kanchi", active: false });
  await boss("PUT", `/products/${p.id}/draft`, { brand: "Alankara", details: { weave_origin: "kanchi" } });
  await publish(p.id);
  expect(
    (await call(null, "GET", "/site/products/woven")).data.facts.find((f: { key: string }) => f.key === "weave_origin")
      .text,
  ).toBe("Kanchi");
  await boss("PUT", `/config/fields/${field.id}`, {
    entity: "product",
    label: "Weave origin",
    kind: "choice",
    active: false,
  });
});
it("a category change keeps every answer", async () => {
  const p = await ready("Moved");
  await boss("PUT", `/products/${p.id}/draft`, { category_id: await category("necklaces") });
  const d = await boss("GET", `/products/${p.id}/draft`);
  expect(d.product.details.border).toBe("Zari");
  expect(d.review.orphans).toContain("border");
});
it("what stock, money and publishing depend on cannot be hidden", async () => {
  const r = await call(w.boss, "PUT", "/config/layouts", {
    entity: "product",
    kind: "list",
    items: [{ key: "price", hidden: true }],
  });
  expect([r.status, r.error.code]).toEqual([409, "protected"]);
  await boss("PUT", "/config/layouts", { entity: "product", kind: "list", items: [{ key: "category", hidden: true }] });
});
it("a category cannot stand under itself", async () => {
  const [main, sub] = [await category("womens-ethnic-wear"), await category("sarees")];
  const r = await call(w.boss, "PUT", `/categories/${main}`, { name: "Women", parent_id: sub });
  expect(r.status).toBe(422);
});
it("only the right people change these", async () => {
  const supplier = await w.supplier("cat@x.test", "Cat"),
    warehouse = await w.staff("wh@x.test", ["warehouse"]);
  for (const [who, method, path, body] of [
    [supplier, "GET", "/config/product", undefined],
    [supplier, "GET", "/categories", undefined],
    [warehouse, "POST", "/config/fields", { entity: "product", label: "X", kind: "text" }],
    [warehouse, "POST", "/products/drafts", { name: "X" }],
  ] as const)
    expect((await call(who, method, path, body)).status, path).toBe(403);
});

it("keeps website changes private until they are published, and can go back", async () => {
  const [b] = await w.sql`select id from businesses`,
    body = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#a03" } })
      .jpeg()
      .toBuffer(),
    path = `internal/${crypto.randomUUID()}.jpg`;
  w.providers.files.set(path, { body, type: "image/jpeg" });
  const [doc] =
    await w.sql`insert into documents (owner_type, owner_id, kind, filename, mime, size_bytes, path, uploaded) values ('site', ${b!.id}, 'photo', 'hero.jpg', 'image/jpeg', ${body.length}, ${path}, true) returning id`;
  const guest = async (p: string) => (await call(null, "GET", p)).data;
  const banner = (title: string, more = {}) => ({
    data: {
      sections: [
        { id: "hero", kind: "banner", title, image: `site/${doc!.id}`, button: "Look", link: "/shop", ...more },
      ],
    },
  });
  const state = async (key: string) =>
    (await boss("GET", "/website")).parts.find((p: { key: string }) => p.key === key).state;

  await boss("PUT", "/website/home", banner("First"));
  expect((await guest("/site/home")).sections).toEqual([]);
  expect((await boss("GET", "/website/preview")).sections[0]).toMatchObject({ title: "First" });
  await boss("POST", "/website/publish", { keys: ["home"], note: "" });
  const first = (await guest("/site/home")).sections[0];
  expect(first).toMatchObject({ title: "First", image: expect.stringContaining(`media/site/${doc!.id}-1600.webp`) });
  expect(await state("home")).toBe("published");
  // Opening and saving without a change is not a change, and publishing it again adds no version.
  expect((await boss("POST", "/website/publish", { keys: ["home"], note: "" })).repeated).toBe(true);

  await boss("PUT", "/website/home", banner("Second"));
  expect(await state("home")).toBe("edited");
  expect((await guest("/site/home")).sections[0].title).toBe("First");
  await boss("POST", "/website/publish", { keys: ["home"], note: "" });
  await boss("POST", "/website/home/versions/1/restore");
  expect((await guest("/site/home")).sections[0].title).toBe("Second");
  await boss("POST", "/website/home/discard-changes");
  expect(await state("home")).toBe("published");

  // A link that leads nowhere, or a script, never reaches a customer.
  await boss("PUT", "/website/home", banner("Third", { link: "/collections/no-such" }));
  const dead = await call(w.boss, "POST", "/website/publish", { keys: ["home"], note: "" });
  expect(dead.status).toBe(422);
  expect(dead.error.details[0].path).toBe("sections.0.link");
  expect((await call(w.boss, "PUT", "/website/home", banner("X", { link: "javascript:alert(1)" }))).status).toBe(422);
  expect((await call(w.boss, "PUT", "/website/home", banner("X", { link: "//evil.example" }))).status).toBe(422);
  expect((await call(null, "GET", "/website")).status).toBe(401);
});
it("shows an announcement only in its time, and a page only once it has text", async () => {
  const save = async (from: string | null, to: string | null) => {
    await boss("PUT", "/website/announcement", { data: { text: "Free shipping", link: "", from, to, hidden: false } });
    await boss("POST", "/website/publish", { keys: ["announcement"], note: "" });
    return (await call(null, "GET", "/site/shop")).data.announcement;
  };
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  expect(await save(day(-1), day(1))).toMatchObject({ text: "Free shipping" });
  expect(await save(day(1), day(2))).toBeNull();
  expect(await save(day(-2), day(-1))).toBeNull();
  await boss("POST", "/website/publish", { keys: ["about", "footer"], note: "" });
  const links = async () =>
    (await call(null, "GET", "/site/shop")).data.footer.links.map((l: { link: string }) => l.link);
  expect(await links()).not.toContain("/pages/about");
  expect((await call(null, "GET", "/site/pages/about")).status).toBe(404);
  await boss("PUT", "/website/about", { data: { title: "About us", body: "We work with weavers." } });
  await boss("POST", "/website/publish", { keys: ["about"], note: "" });
  expect(await links()).toContain("/pages/about");
  expect((await call(null, "GET", "/site/pages/about")).data.body).toBe("We work with weavers.");
});
it("filters the product list, and changes only the rules that are sent", async () => {
  const live = await boss("GET", "/products?website=published"),
    all = await boss("GET", "/products");
  expect(live.rows.length).toBeGreaterThan(0);
  expect(all.rows.length).toBeGreaterThanOrEqual(live.rows.length);
  expect(live.rows.every((r: { web_status: string }) => r.web_status === "published")).toBe(true);
  const names = (await boss("GET", "/products?sort=name")).rows.map((r: { name: string }) => r.name.toLowerCase());
  expect(names).toEqual([...names].sort());
  const before = (await boss("GET", "/settings")).business.settings;
  await boss("PUT", "/settings/rules", { settings: { lowStockAt: 5 } });
  expect((await boss("GET", "/settings")).business.settings).toEqual({ ...before, lowStockAt: 5 });
  await boss("PUT", "/settings/rules", { settings: { lowStockAt: before.lowStockAt } });
});
