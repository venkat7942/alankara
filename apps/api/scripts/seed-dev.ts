/**
 * DEVELOPMENT SAMPLE DATA. Names start with "Sample" and prices are invented.
 * Refuses to run on a database that already has suppliers. Run: npm run seed:dev -- --yes
 */
import * as base from "@/repositories/base";
import { database, write } from "@/repositories/db";
import { upsertSupplierProduct } from "@/repositories/purchasing";
import * as admin from "@/services/admin";
import * as inventory from "@/services/inventory";
import { SYSTEM } from "@alankara/shared/types/actor";

if (!process.argv.includes("--yes")) {
  console.error("This adds sample data. Run it again with -- --yes if this is a development database.");
  process.exit(1);
}
if (await write(SYSTEM, (tx) => base.find(tx, "suppliers", {}))) {
  console.error("This database already has suppliers. Nothing was added.");
  process.exit(1);
}
await admin.saveRate(SYSTEM, { currency: "INR", rate_date: "2026-01-01", usd_per_unit: "0.0115" });
const warehouse =
  (await write(SYSTEM, (tx) => base.find(tx, "warehouses", { is_default: true }))) ??
  (await admin.saveWarehouse(SYSTEM, {
    code: "PHX",
    name: "Sample Phoenix warehouse",
    address: { line1: "100 Sample St", city: "Phoenix", state: "AZ", postal_code: "85001", country: "US" },
    is_default: true,
  }));
const bin = (await write(SYSTEM, (tx) => base.find(tx, "bins", { warehouse_id: warehouse.id })))!;
const DATA: [string, string, string, [string, string, number, number, number, number][]][] = [
  // supplier, place, category, products: name, sku, rupees, grams, price in cents, opening stock
  [
    "Sample Kondapalli Artisans",
    "Kondapalli, Andhra Pradesh",
    "Handicrafts",
    [
      ["Kondapalli dancing doll", "KON-DOLL", 350, 300, 2900, 24],
      ["Kondapalli bullock cart", "KON-CART", 520, 650, 4200, 10],
      ["Kalamkari wall hanging", "KAL-WALL", 900, 250, 5200, 8],
    ],
  ],
  [
    "Sample Puja Stores",
    "Hyderabad, Telangana",
    "Puja samagri",
    [
      ["Brass five-wick lamp", "PUJ-LAMP", 1450, 1200, 7900, 6],
      ["Everyday puja kit", "PUJ-KIT", 280, 500, 2400, 30],
      ["Tulasi mala", "PUJ-TULASI", 60, 30, 999, 3],
    ],
  ],
  [
    "Sample Devotional Books",
    "Gorakhpur, Uttar Pradesh",
    "Books",
    [
      ["Bhagavad Gita, Telugu", "BOK-GITA-TE", 180, 600, 1800, 40],
      ["Hanuman Chalisa pocket book", "BOK-CHALISA", 15, 40, 500, 120],
    ],
  ],
  [
    "Sample Temple Jewelry",
    "Machilipatnam, Andhra Pradesh",
    "Jewelry",
    [
      ["Temple jhumka earrings", "JEW-JHUMKA", 420, 45, 3400, 15],
      ["Kasu mala necklace", "JEW-KASU", 1100, 120, 6800, 5],
    ],
  ],
];
for (const [name, place, category, items] of DATA) {
  const supplier = await write(SYSTEM, async (tx) => {
    const s = await base.insert(tx, "suppliers", {
      name,
      email: `${name.toLowerCase().replace(/\W+/g, ".")}@example.com`,
      contact_name: "Sample contact",
      address: { city: place },
    });
    for (const st of ["registered", "under_review", "approved"])
      await base.setStatus(tx, "suppliers", s.id, st, "Sample data");
    return s;
  });
  for (const [title, sku, rupees, grams, price, stock] of items) {
    const variant = await write(SYSTEM, async (tx) => {
      const p = await base.insert(tx, "products", {
        name: title,
        description: "Sample product for development. Replace before you sell.",
        category,
        status: "draft",
      });
      const v = await base.insert(tx, "variants", {
        product_id: p.id,
        sku,
        title: "Default",
        weight_g: grams,
        price_minor: price,
      });
      await upsertSupplierProduct(tx, {
        supplier_id: supplier.id,
        variant_id: v.id,
        supplier_sku: "",
        currency: "INR",
        unit_cost_minor: rupees * 100,
        moq: 10,
        lead_time_days: 15,
      });
      return v;
    });
    await inventory.adjust(SYSTEM, {
      idempotency_key: `sample-${sku}`,
      variant_id: variant.id,
      bin_id: bin.id,
      quantity: stock,
      reason: "Sample opening stock",
      write_off: false,
      unit_cost_minor: Math.round(rupees * 1.15 * 1.4),
    });
  }
}
console.log("Sample suppliers, products and stock added.");
await database().end();
