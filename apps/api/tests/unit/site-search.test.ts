import { expect, test } from "vitest";
import { checkDetails, combinations, slugOf, visible, type FieldDef } from "@alankara/shared/utilities/fields";
import { arrange } from "@alankara/shared/utilities/layouts";
import { followsRule, priceNow, purchasable, searchCatalog, type Item } from "@/services/site-search";

const field = (key: string, values: string[], more: Partial<FieldDef> = {}): FieldDef => ({
  id: key,
  key,
  label: key,
  help: "",
  kind: "choice",
  unit: "",
  required: false,
  default_value: null,
  makes_variants: false,
  show_if: {},
  section: "Details",
  sort: 1,
  active: true,
  choices: values.map((v) => {
    const [value, group = ""] = v.split("<");
    return { value: value!, label: value!, group_value: group, swatch: "", active: true };
  }),
  ...more,
});
const color = field("color", ["red", "green", "emerald_green<green", "blue"], { makes_variants: true }),
  size = field("size", ["s", "m", "l"], { makes_variants: true }),
  fabric = field("fabric", ["silk", "cotton"]);
const FIELDS = [color, size, fabric];
const item = (
  id: string,
  variants: [Record<string, string>, number | null, number, (number | null)?][],
  more: { details?: Item["data"]["details"]; name?: string; mode?: "sell" | "coming_soon"; categories?: string[] } = {},
): Item => ({
  id,
  published_at: new Date("2026-12-01"),
  featured: false,
  web_sort: 0,
  categories: more.categories ?? ["women", "sarees"],
  collections: [],
  words: "Sarees",
  data: {
    slug: id,
    name: more.name ?? id,
    short: "",
    description: "",
    category_id: null,
    brand: "",
    origin: "IN",
    care: "",
    unit: "piece",
    video: "",
    details: more.details ?? {},
    tags: [],
    keywords: [],
    badge: "",
    featured: false,
    mode: more.mode ?? "sell",
    show_from: null,
    sold_out: "default",
    sort: 0,
    images: [],
    variants: [],
    related: [],
    meta_title: "",
    meta_description: "",
  },
  variants: variants.map(([options, price, free, was], n) => ({
    id: `${id}-${n}`,
    sku: `${id}-${n}`.toUpperCase(),
    title: "",
    options,
    price_minor: price,
    sale_price_minor: null,
    sale_from: null,
    sale_to: null,
    weight_g: 1,
    price,
    was: was ?? null,
    free,
    buy: "ok",
  })),
});
const kurti = item(
    "kurti",
    [
      [{ color: "red", size: "s" }, 3000, 5],
      [{ color: "blue", size: "l" }, 4000, 0],
    ],
    { details: { fabric: "cotton" }, name: "Block print kurti", categories: ["women", "kurtis"] },
  ),
  saree = item("saree", [[{ color: "emerald_green" }, 7999, 10, 9999]], {
    details: { fabric: "silk" },
    name: "Emerald saree",
  }),
  plain = item("plain", [[{ color: "red" }, 2000, 0]], { details: { fabric: "silk" }, name: "Plain saree" });
const ALL = [plain, kurti, saree],
  ids = (q: Parameters<typeof searchCatalog>[2]) => searchCatalog(ALL, FIELDS, q).found.map((i) => i.id);

test("color, size, price and stock must be true of one variant", () => {
  expect(ids({ choices: { color: ["red"], size: ["l"] } })).toEqual([]);
  expect(ids({ choices: { color: ["red"], size: ["s"] } })).toEqual(["kurti"]);
  expect(ids({ choices: { color: ["blue"] }, in_stock: true })).toEqual([]);
  expect(ids({ choices: { size: ["l"] }, max: 3500 })).toEqual([]);
});
test("choices of one group widen, groups narrow, and a shade is found under its color", () => {
  expect(ids({ choices: { color: ["green"] } })).toEqual(["saree"]);
  expect(ids({ choices: { color: ["green", "blue"] } }).sort()).toEqual(["kurti", "saree"]);
  expect(ids({ choices: { color: ["green", "blue"], fabric: ["silk"] } })).toEqual(["saree"]);
});
test("the number beside a choice is what choosing it gives", () => {
  const base = { choices: { fabric: ["silk"] } };
  for (const f of searchCatalog(ALL, FIELDS, base).filters)
    for (const c of f.choices)
      expect(c.count, `${f.key} ${c.value}`).toBe(ids({ choices: { ...base.choices, [f.key]: [c.value] } }).length);
});
test("search takes part of a word, any case, SKU, category and color", () => {
  expect(ids({ q: "EMER" })).toEqual(["saree"]);
  expect(ids({ q: "kurti-0" })).toEqual(["kurti"]);
  expect(ids({ q: "green sarees" })).toEqual(["saree"]);
  expect(ids({ q: "nothing" })).toEqual([]);
});
test("sold out is always last, and sorting works", () => {
  expect(ids({ sort: "price_up" })).toEqual(["kurti", "saree", "plain"]);
  expect(ids({ sort: "price_down" })).toEqual(["saree", "kurti", "plain"]);
  expect(ids({ sort: "discount" })[0]).toBe("saree");
});
test("a page beyond the end shows the last page", () => {
  const many = Array.from({ length: 30 }, (_, n) => item(`p${n}`, [[{}, 1000, 1]]));
  const r = searchCatalog(many, FIELDS, { page: 9 });
  expect([r.page, r.pages, r.shown.length, r.total]).toEqual([2, 2, 6, 30]);
});
test("a sale price counts only between its dates and only when lower", () => {
  const v = {
    price_minor: 1000,
    sale_price_minor: 800,
    sale_from: "2026-01-01T00:00:00Z",
    sale_to: "2026-02-01T00:00:00Z",
  };
  expect(priceNow(v, new Date("2026-01-15"))).toEqual({ price: 800, was: 1000 });
  expect(priceNow(v, new Date("2026-02-01T00:00:00Z"))).toEqual({ price: 1000, was: null });
  expect(priceNow({ ...v, sale_price_minor: 1200 }, new Date("2026-01-15"))).toEqual({ price: 1000, was: null });
});
test("nothing can be bought when any part is missing", () => {
  const ok = { mode: "sell", price: 100, free: 1, checkout: "shopify", synced: true } as const;
  expect(purchasable(ok)).toBe("ok");
  expect(purchasable({ ...ok, mode: "coming_soon" })).toBe("coming_soon");
  expect(purchasable({ ...ok, price: null })).toBe("no_price");
  expect(purchasable({ ...ok, free: 0 })).toBe("sold_out");
  expect(purchasable({ ...ok, checkout: null })).toBe("no_checkout");
  expect(purchasable({ ...ok, synced: false })).toBe("not_synced");
  expect(purchasable({ ...ok, checkout: "practice", synced: false })).toBe("ok");
});
test("rule collections fill themselves", () => {
  expect(followsRule(kurti, { max_price_minor: 3500 })).toBe(true);
  expect(followsRule(saree, { max_price_minor: 3500 })).toBe(false);
  expect(followsRule(saree, { on_sale: true })).toBe(true);
  expect(followsRule(saree, {})).toBe(false);
  expect(followsRule(saree, { newer_than_days: 60 }, Date.parse("2026-12-25"))).toBe(true);
  expect(followsRule(saree, { newer_than_days: 10 }, Date.parse("2026-12-25"))).toBe(false);
});
test("answers to fields the category does not have are kept and named", () => {
  const r = checkDetails([fabric], { fabric: "silk", stone: "ruby" });
  expect(r).toEqual({ values: { fabric: "silk", stone: "ruby" }, problems: [], orphans: ["stone"] });
});
test("a choice that was switched off stays valid where it was stored, and nowhere else", () => {
  const f = { ...fabric, choices: fabric.choices.map((c) => ({ ...c, active: c.value !== "silk" })) };
  expect(checkDetails([f], { fabric: "silk" }, { fabric: "silk" }).problems).toEqual([]);
  expect(checkDetails([f], { fabric: "silk" }).problems).toHaveLength(1);
});
test("a mandatory field counts only when it is shown", () => {
  const lining = field("lining", ["yes"], { required: true, show_if: { field: "fabric", in: ["silk"] } });
  expect(visible(lining, { fabric: "cotton" })).toBe(false);
  expect(checkDetails([fabric, lining], { fabric: "cotton" }, {}, true).problems).toEqual([]);
  expect(checkDetails([fabric, lining], { fabric: "silk" }, {}, true).problems.map((p) => p.key)).toEqual(["lining"]);
});
test("small helpers", () => {
  expect(combinations({ color: ["red", "blue"], size: ["s", "m"], none: [] })).toHaveLength(4);
  expect(combinations({})).toEqual([]);
  expect(slugOf("Women's  Décor, ₹ & more ")).toBe("womens-decor-more");
  const parts = [
    { key: "a", label: "A", locked: true },
    { key: "b", label: "B" },
    { key: "c", label: "C" },
  ];
  expect(
    arrange(parts, [
      { key: "b", hidden: true },
      { key: "a", hidden: true },
    ]).map((p) => [p.key, p.hidden]),
  ).toEqual([
    ["b", true],
    ["a", false],
    ["c", false],
  ]);
});
