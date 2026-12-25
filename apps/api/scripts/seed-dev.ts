/**
 * DEVELOPMENT SAMPLE DATA. Names start with "Sample" and prices are invented.
 * Refuses to run on a database that already has suppliers. Run: npm run seed:dev -- --yes
 */
import { connected } from "@/config/env";
import * as base from "@/repositories/base";
import { database, write } from "@/repositories/db";
import { upsertSupplierProduct } from "@/repositories/purchasing";
import * as admin from "@/services/admin";
import * as bills from "@/services/bills";
import * as inventory from "@/services/inventory";
import * as orders from "@/services/orders";
import * as proposals from "@/services/proposals";
import * as purchasing from "@/services/purchase-orders";
import * as receiving from "@/services/receiving";
import * as shipments from "@/services/shipments";
import * as sourcing from "@/services/sourcing";
import * as pv from "@/validators/purchasing";
import { proposal } from "@/validators/suppliers";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { daysAgo } from "@alankara/shared/utilities/dates";

if (!process.argv.includes("--yes")) {
  console.error("This adds sample data. Run it again with -- --yes if this is a development database.");
  process.exit(1);
}
if (connected.books()) {
  console.error("Druthion Books is connected here. Sample money would reach it. Nothing was added.");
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
const made: Record<string, { id: string; supplier: string; rupees: number; price: number; title: string }> = {},
  makers: string[] = [];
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
  makers.push(supplier.id);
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
        reorder_level: 5,
        reorder_quantity: 20,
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
    made[sku] = { id: variant.id, supplier: supplier.id, rupees, price, title };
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

/** Buying: one order at each point of the way from an idea to a paid bill. */
const by = (supplier: string): Actor => ({ ...SYSTEM, system: false, supplierId: supplier, label: "Sample contact" });
type Stop = "draft" | "sent" | "making" | "moving" | "arrived" | "received" | "paid";
const FAR: Stop[] = ["draft", "sent", "making", "moving", "arrived", "received", "paid"];
async function buy(skus: [string, number][], until: Stop) {
  const reach = (s: Stop) => FAR.indexOf(until) >= FAR.indexOf(s),
    first = made[skus[0]![0]]!,
    maker = by(first.supplier);
  const po = await purchasing.create(
    SYSTEM,
    pv.purchaseOrder.parse({
      supplier_id: first.supplier,
      warehouse_id: warehouse.id,
      advance_bp: 3000,
      expected_ship_date: daysAgo(-10),
      lines: skus.map(([sku, quantity]) => ({
        variant_id: made[sku]!.id,
        quantity,
        unit_cost_minor: made[sku]!.rupees * 100,
      })),
    }),
  );
  if (!reach("sent")) return;
  await purchasing.staffMove(SYSTEM, po.id, "approved", "");
  await purchasing.staffMove(SYSTEM, po.id, "sent", "");
  if (!reach("making")) return;
  await purchasing.supplierMove(maker, po.id, "accepted", "");
  await purchasing.supplierMove(maker, po.id, "in_procurement", "");
  if (!reach("moving")) return;
  await purchasing.supplierMove(maker, po.id, "ready_to_ship", "");
  const lines = await write(SYSTEM, (tx) => base.list(tx, "po_lines", { purchase_order_id: po.id }));
  const box = await shipments.create(
    maker,
    pv.shipment.parse({
      origin: "Hyderabad",
      carrier: "DHL",
      tracking_number: `SAMPLE-${po.number}`,
      cartons: 2,
      expected_at: daysAgo(-6),
      lines: lines.map((l) => ({ po_line_id: l.id, quantity: l.quantity })),
    }),
  );
  await write(SYSTEM, async (tx) => {
    for (const kind of ["commercial_invoice", "packing_list"])
      await base.insert(tx, "documents", {
        owner_type: "shipment",
        owner_id: box.id,
        kind,
        filename: `Sample ${kind.replace("_", " ")}.pdf`,
        mime: "application/pdf",
        size_bytes: 1,
        path: `sample/${box.id}/${kind}.pdf`,
        uploaded: true,
      });
  });
  await shipments.move(maker, box.id, "dispatched", "");
  await shipments.move(maker, box.id, "in_transit", "");
  if (!reach("arrived")) return;
  await shipments.reviewCompliance(SYSTEM, box.id, { status: "cleared", notes: "Sample" });
  for (const st of ["customs_clearance", "released", "delivered"] as const)
    await shipments.move(SYSTEM, box.id, st, "");
  const bill = await bills.submit(
    maker,
    pv.bill.parse({
      purchase_order_id: po.id,
      supplier_invoice_number: `S-${po.number}`,
      invoice_date: daysAgo(3),
      lines: lines.map((l) => ({
        po_line_id: l.id,
        quantity: l.quantity,
        unit_cost_minor: l.unit_cost_minor,
      })),
    }),
  );
  if (!reach("received")) return;
  const packed = await write(SYSTEM, (tx) => base.list(tx, "shipment_lines", { shipment_id: box.id }));
  await receiving.receive(
    SYSTEM,
    box.id,
    pv.receipt.parse({
      idempotency_key: `sample-count-${box.number}`,
      lines: packed.map((l) => ({ shipment_line_id: l.id, bin_id: bin.id, accepted: l.quantity })),
    }),
  );
  await bills.approve(SYSTEM, bill.id);
  if (!reach("paid")) return;
  await bills.recordPayment(
    SYSTEM,
    pv.payment.parse({
      idempotency_key: `sample-pay-${po.number}`,
      bill_id: bill.id,
      amount_minor: bill.total_minor,
      method: "Bank transfer",
      reference: "SAMPLE",
      paid_on: daysAgo(1),
    }),
  );
}
await buy([["PUJ-TULASI", 100]], "draft");
await buy([["JEW-KASU", 10]], "sent");
await buy([["BOK-GITA-TE", 30]], "making");
await buy(
  [
    ["KON-DOLL", 20],
    ["KON-CART", 10],
  ],
  "moving",
);
await buy([["PUJ-LAMP", 10]], "arrived");
await buy([["PUJ-KIT", 20]], "received");
await buy([["JEW-JHUMKA", 25]], "paid");

/** Ideas: what a supplier offers, and one request for quotes. */
for (const [name, sent] of [
  ["Sample etikoppaka toy set", true],
  ["Sample silk pouch", false],
] as const) {
  const p = await proposals.save(
    by(makers[0]!),
    null,
    proposal.parse({ name, category: "Handicrafts", unit_cost_minor: 42000, moq: 10, weight_g: 300 }),
  );
  if (sent) await proposals.move(by(makers[0]!), p.id, "submitted");
}
await sourcing.requisition(SYSTEM, { variant_id: made["JEW-KASU"]!.id, quantity: 20, reason: "Sample: running low" });

/** Selling: orders as Shopify would send them, at every step from payment to delivery. */
type End = "unpaid" | "paid" | "picking" | "packed" | "shipped" | "delivered" | "returned";
const SALES: [string, string, [string, number][], number, End][] = [
  ["Sample Anita", "Dallas", [["KON-DOLL", 2]], 26, "delivered"],
  [
    "Sample Ravi",
    "Edison",
    [
      ["BOK-CHALISA", 6],
      ["PUJ-KIT", 1],
    ],
    22,
    "delivered",
  ],
  ["Sample Meera", "Fremont", [["JEW-JHUMKA", 1]], 17, "returned"],
  ["Sample Suresh", "Phoenix", [["PUJ-LAMP", 1]], 12, "delivered"],
  [
    "Sample Kavya",
    "Atlanta",
    [
      ["KAL-WALL", 1],
      ["KON-DOLL", 1],
    ],
    5,
    "shipped",
  ],
  ["Sample Arjun", "Seattle", [["BOK-GITA-TE", 3]], 4, "shipped"],
  ["Sample Divya", "Chicago", [["KON-CART", 1]], 2, "packed"],
  ["Sample Nikhil", "Austin", [["PUJ-KIT", 2]], 1, "picking"],
  ["Sample Priya", "Boston", [["JEW-KASU", 1]], 1, "paid"],
  ["Sample Anita", "Dallas", [["KON-DOLL", 1]], 0, "paid"],
  ["Sample Teja", "Denver", [["PUJ-TULASI", 1]], 0, "unpaid"],
];
for (const [i, [name, city, items, ago, end]] of SALES.entries()) {
  const placed = new Date(Date.now() - ago * 86_400_000 - 3_600_000).toISOString(),
    subtotal = items.reduce((n, [sku, q]) => n + made[sku]!.price * q, 0),
    total = subtotal + 500,
    paid = end !== "unpaid";
  const { id } = await write(SYSTEM, (tx) =>
    orders.syncChannelOrder(tx, {
      externalId: `sample-${i + 1}`,
      name: `#S${1001 + i}`,
      placedAt: placed,
      updatedAt: placed,
      cancelledAt: null,
      financialStatus: paid ? "paid" : "pending",
      currency: "USD",
      subtotal,
      discount: 0,
      shipping: 500,
      tax: 0,
      total,
      paid: paid ? total : 0,
      fees: paid ? Math.round(total * 0.029) + 30 : 0,
      customer: { email: `${name.toLowerCase().replace(" ", ".")}@example.com`, name, phone: "" },
      checkoutId: null,
      shippingMethod: "",
      payments: [],
      billing: {},
      address: { name, line1: "1 Sample St", city, state: "", postal_code: "", country: "US" },
      lines: items.map(([sku, quantity], n) => ({
        externalId: `sample-${i + 1}-${n}`,
        variantExternalId: null,
        sku,
        title: made[sku]!.title,
        quantity,
        currentQuantity: quantity,
        unitPrice: made[sku]!.price,
        discount: 0,
        tax: 0,
      })),
      refunds: [],
      returns: [],
    }),
  );
  if (["unpaid", "paid"].includes(end)) continue;
  await orders.step(SYSTEM, id, "picking", "");
  if (end === "picking") continue;
  await orders.step(SYSTEM, id, "packing", "");
  const lines = (await write(SYSTEM, (tx) => base.list(tx, "order_lines", { order_id: id }))).map((l) => ({
    order_line_id: l.id,
    quantity: l.quantity,
  }));
  const parcel = await orders.pack(SYSTEM, id, { lines });
  if (end === "packed") continue;
  await orders.ship(SYSTEM, parcel.id, {
    carrier: "USPS",
    tracking_number: `SAMPLE${9400 + i}`,
    tracking_url: "",
    shipping_cost_minor: 480,
  });
  if (end === "shipped") continue;
  await orders.deliver(SYSTEM, parcel.id);
  if (end === "returned") await orders.requestReturn(SYSTEM, id, { reason: "Sample: changed mind", lines });
}
// Nothing here may ever reach a real store or inbox, even when this computer is connected to one.
await write(SYSTEM, async (tx) => {
  for (const job of await base.list(tx, "outbox", { status: "pending" }))
    await base.update(tx, "outbox", job.id, { status: "cancelled" });
});
console.log("Sample suppliers, products, purchase orders and customer orders added.");
await database().end();
