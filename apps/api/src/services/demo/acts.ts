import { latestRate } from "@/repositories/common";
import { message, paidOrder } from "@/integrations/checkout/practice";
import { putFile } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import { ask, write } from "@/repositories/db";
import { upsertSupplierProduct } from "@/repositories/purchasing";
import { conflict } from "@/utilities/errors";
import * as pv from "@/validators/purchasing";
import { supplier } from "@/validators/suppliers";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { addDays, daysAgo, today } from "@alankara/shared/utilities/dates";
import type { FieldDef } from "@alankara/shared/utilities/fields";
import * as catalog from "@/repositories/catalog";
import * as admin from "../admin";
import * as bills from "../bills";
import * as checkout from "../checkout";
import * as costing from "../costing";
import * as inventory from "../inventory";
import * as orders from "../orders";
import * as products from "../products";
import * as publishing from "../publishing";
import * as purchasing from "../purchase-orders";
import * as receiving from "../receiving";
import * as shipments from "../shipments";
import * as suppliers from "../suppliers";
import { describe, type SampleProduct } from "./catalog";
import { draw } from "./drawings";

/**
 * The steps of the business, made by the same services as the buttons. The generator and the scenarios are built from
 * these, so sample records follow every rule real ones do. Two people take part: one enters, the owner approves.
 */
export const VISITOR = { name: "sample visitor", from: "sample visitor" };
export type Crew = { owner: Actor; helper: Actor };
export const crew = (actor: Actor): Crew => ({
  owner: { ...SYSTEM, userId: actor.userId, label: "Sample data" },
  helper: { ...SYSTEM, label: "Sample helper" },
});
export const contactOf = (supplierId: string): Actor => ({
  ...SYSTEM,
  system: false,
  supplierId,
  label: "Sample contact",
});
export const row = <T extends Parameters<typeof base.find>[1]>(table: T, match: Parameters<typeof base.find<T>>[2]) =>
  ask((tx) => base.find(tx, table, match));
export const rows = <T extends Parameters<typeof base.list>[1]>(
  table: T,
  match: Parameters<typeof base.list<T>>[2],
  order?: string,
) => ask((tx) => base.list(tx, table, match, order));
export async function need<T>(found: Promise<T | null>, what: string): Promise<T> {
  const r = await found;
  if (!r) throw conflict(`${what} was not found.`);
  return r;
}

/** Where the sample goods go: the main warehouse when there is one, and two sample warehouses beside it. */
export async function stage(c: Crew, key: string, warehouse: string | null = null, days = 1) {
  const first = daysAgo(days + 30),
    rate = await ask((tx) => latestRate(tx, "INR", first));
  if (!rate) await admin.saveRate(c.owner, { currency: "INR", rate_date: first, usd_per_unit: "0.0115" });
  let main = warehouse
    ? await need(row("warehouses", { id: warehouse }), "The warehouse")
    : await row("warehouses", { is_default: true });
  if (!warehouse)
    for (const [code, name, city, state, zip] of [
      ["SPH", "Sample Phoenix warehouse", "Phoenix", "AZ", "85001"],
      ["SNJ", "Sample New Jersey warehouse", "Edison", "NJ", "08817"],
    ] as const) {
      const w = await admin.saveWarehouse(c.owner, {
        code: `${code}${key}`.toUpperCase(),
        name,
        address: { line1: "1 Sample St", city, state, postal_code: zip, country: "US" },
        is_default: !main,
      });
      main ??= w;
    }
  return {
    warehouse: main!.id,
    bin: (await need(row("bins", { warehouse_id: main!.id }), "A shelf in the warehouse")).id,
  };
}

export const addSupplier = (c: Crew, [name, contact, place, state]: [string, string, string, string], key: string) =>
  suppliers.add(
    c.owner,
    supplier.parse({
      name,
      contact_name: `Sample ${contact}`,
      email: `sample.${name.slice(7).toLowerCase().replace(/\W+/g, ".")}.${key}@example.com`,
      phone: "+91 40 5550100",
      address: { city: place, state, country: "IN" },
      payment_terms: "30% advance, the rest after inspection",
      payment_terms_days: 30,
    }),
  );

/** What one unit costs in cents once it is on the shelf: the purchase price, and a quarter for freight and duty. */
export const landedCents = (rupees: number) => Math.round(rupees * 1.15 * 1.25);
export type MadeProduct = {
  id: string;
  variants: { id: string; sku: string; attributes: Record<string, string>; price: number }[];
};
export type ProductPlan = {
  bin: string;
  supplier: string | null;
  images: boolean;
  publish: boolean;
  maxVariants: number;
};
export async function makeProduct(c: Crew, p: SampleProduct, seed: number, o: ProductPlan): Promise<MadeProduct> {
  const { category, collections, fields } = await ask(async (tx) => ({
    category: await base.find(tx, "categories", { slug: p.category }),
    collections: await base.list(tx, "collections", { slug: p.collections }),
    fields: await catalog.fields(tx, "product"),
  }));
  if (!category) throw conflict(`The category ${p.category} is not there any more, so ${p.name} cannot be made.`);
  const made = await products.create(c.owner, { name: `Sample ${p.name}`, category_id: category.id }),
    id = made.id;
  if (!(await row("products", { code: p.code })))
    await write(c.owner, (tx) => base.update(tx, "products", id, { code: p.code }));
  // Answers to fields the owner removed or switched off are left out.
  const known = new Set(fields.filter((f: FieldDef) => f.active).map((f) => f.key));
  await products.save(c.owner, id, {
    display_name: p.name,
    badge: "Sample",
    brand: "Sample",
    ...(p.state !== "incomplete" && {
      description: describe(p),
      short_description: describe(p).split(". ")[0] + ".",
      care_instructions: "Keep dry and store in a cloth bag.",
      compliance_status: "cleared",
      details: Object.fromEntries(
        Object.entries({ ...p.details, occasion: p.occasion }).filter(([k]) => known.has(k)),
      ) as never,
    }),
    tags: p.occasion,
    collection_ids: collections.map((x) => x.id),
    ...(o.supplier && { default_supplier_id: o.supplier }),
  });
  const size = p.category === "bangles" ? "bangle_size" : "size";
  const combos = p.colors
    .flatMap((color) =>
      p.sizes.length ? p.sizes.map((s) => ({ color, [size]: s })) : [{ color } as Record<string, string>],
    )
    .slice(0, o.maxVariants);
  await products.addVariants(c.owner, id, combos);
  const list = await rows("variants", { product_id: id }, "sku"),
    // In the order of the list, so a small stock goes to the first sizes.
    ordered = combos.map((x) =>
      list.find((v) => JSON.stringify(sorted(v.attributes as object)) === JSON.stringify(sorted(x)))!,
    ),
    alone = ordered.length === 1 && !(await row("variants", { sku: p.code }));
  await products.saveVariants(c.owner, id, {
    variants: ordered.map((v) => ({
      id: v.id,
      ...(alone && { sku: p.code }),
      weight_g: p.grams,
      reorder_level: ordered.length > 1 ? 2 : 5,
      reorder_quantity: ordered.length > 1 ? 6 : 15,
      ...(p.state !== "no_price" && {
        price_minor: p.price,
        price_reason: "Sample price",
        ...(p.sale && { sale_price_minor: p.sale }),
      }),
    })),
  });
  if (o.supplier)
    await write(c.owner, async (tx) => {
      for (const v of ordered)
        await upsertSupplierProduct(tx, {
          supplier_id: o.supplier!,
          variant_id: v.id,
          supplier_sku: `V-${p.code}`,
          currency: "INR",
          unit_cost_minor: p.rupees * 100,
          moq: 5,
          lead_time_days: 10 + (seed % 15),
        });
    });
  const share = ordered.map((_, i) => Math.floor(p.stock / ordered.length) + (i < p.stock % ordered.length ? 1 : 0));
  if (p.stock)
    await inventory.openingStock(c.owner, id, {
      idempotency_key: `sample:${id}`,
      bin_id: o.bin,
      in_books: true,
      lines: ordered.flatMap((v, i) =>
        share[i] ? [{ variant_id: v.id, quantity: share[i], unit_cost_minor: landedCents(p.rupees) }] : [],
      ),
    });
  if (o.images) {
    const colors = fields.find((f) => f.key === "color")?.choices ?? [],
      seen = p.colors.filter((x) => ordered.some((v) => (v.attributes as { color?: string }).color === x)).slice(0, 3),
      images = [];
    for (const [i, color] of seen.entries()) {
      const swatch = colors.find((x) => x.value === color)?.swatch ?? "",
        label = colors.find((x) => x.value === color)?.label ?? color;
      images.push({
        document_id: await addPhoto(c, id, await draw(p.shape, swatch, seed + i), `${p.code} ${label}.jpg`),
        alt: `Drawing of ${p.name}, ${label.toLowerCase()}`,
        variant_id: ordered.find((v) => (v.attributes as { color?: string }).color === color)!.id,
      });
    }
    await products.saveImages(c.owner, id, images);
  }
  if (o.publish && o.images && ["live", "off", "soon"].includes(p.state)) {
    await publishing.publish(c.owner, id, { mode: p.state === "soon" ? "coming_soon" : "sell", note: "Sample data" });
    if (p.state === "off") await publishing.unpublish(c.owner, id, "Sample: taken off the website");
  }
  return {
    id,
    variants: ordered.map((v) => ({
      id: v.id,
      sku: alone ? p.code : v.sku,
      attributes: v.attributes as Record<string, string>,
      price: p.price,
    })),
  };
}
const sorted = (o: object) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b));
export async function addPhoto(c: Crew, productId: string, body: Buffer, filename: string) {
  const path = `internal/${crypto.randomUUID()}.jpg`;
  await putFile(path, body, "image/jpeg");
  const d = await write(c.owner, (tx) =>
    base.insert(tx, "documents", {
      owner_type: "product",
      owner_id: productId,
      kind: "photo",
      filename,
      mime: "image/jpeg",
      size_bytes: body.length,
      path,
      uploaded: true,
      uploaded_by: c.owner.userId,
    }),
  );
  return d.id;
}

export type Wanted = { variant_id: string; quantity: number; rupees: number }[];
export async function order(c: Crew, supplierId: string, warehouse: string, wanted: Wanted, more: object = {}) {
  return purchasing.create(
    c.helper,
    pv.purchaseOrder.parse({
      supplier_id: supplierId,
      warehouse_id: warehouse,
      advance_bp: 3000,
      expected_ship_date: addDays(today(), 12),
      notes: "Sample order",
      ...more,
      lines: wanted.map((w) => ({
        variant_id: w.variant_id,
        quantity: w.quantity,
        unit_cost_minor: Math.round(w.rupees * 100),
      })),
    }),
  );
}
export async function approve(c: Crew, poId: string) {
  await purchasing.staffMove(c.owner, poId, "approved", "");
  await purchasing.staffMove(c.owner, poId, "sent", "");
}
export async function accept(poId: string, supplierId: string, until: "accepted" | "in_procurement" | "ready_to_ship") {
  for (const step of ["accepted", "in_procurement", "ready_to_ship"] as const) {
    await purchasing.supplierMove(contactOf(supplierId), poId, step, "");
    if (step === until) break;
  }
}
/** A shipment with its two papers. They are one-line text files, so there is something to open. */
export async function send(
  c: Crew,
  poId: string,
  supplierId: string,
  until: "preparing" | "in_transit" = "in_transit",
) {
  const po = await need(row("purchase_orders", { id: poId }), "The order"),
    lines = (await rows("po_lines", { purchase_order_id: poId }, "id")).filter((l) => l.quantity > l.shipped);
  const box = await shipments.create(
    contactOf(supplierId),
    pv.shipment.parse({
      origin: "Hyderabad",
      carrier: "Sample Air Cargo",
      tracking_number: `SAMPLE-${po.number}`,
      cartons: 2,
      expected_at: addDays(today(), 6),
      lines: lines.map((l) => ({ po_line_id: l.id, quantity: l.quantity - l.shipped })),
    }),
  );
  for (const kind of ["commercial_invoice", "packing_list"]) {
    const path = `internal/${crypto.randomUUID()}.txt`,
      body = Buffer.from(`Sample ${kind.replace("_", " ")} for ${box.number}. Not a real document.\n`);
    await putFile(path, body, "text/plain");
    await write(c.helper, (tx) =>
      base.insert(tx, "documents", {
        owner_type: "shipment",
        owner_id: box.id,
        kind,
        filename: `Sample ${kind.replace("_", " ")}.txt`,
        mime: "text/plain",
        size_bytes: body.length,
        path,
        uploaded: true,
      }),
    );
  }
  if (until === "in_transit") await depart(c, box.id);
  return box;
}
export async function depart(c: Crew, shipmentId: string) {
  await shipments.move(c.helper, shipmentId, "dispatched", "");
  await shipments.move(c.helper, shipmentId, "in_transit", "");
}
export async function arrive(c: Crew, shipmentId: string) {
  await shipments.reviewCompliance(c.owner, shipmentId, { status: "cleared", notes: "Sample check" });
  for (const st of ["customs_clearance", "released", "delivered"]) await shipments.move(c.helper, shipmentId, st, "");
}
export type Counted = { accepted: number; damaged?: number; rejected?: number; missing?: number; note?: string };
/** Counts goods in. Without `counts` everything arrived in good order. */
export async function count(
  c: Crew,
  shipmentId: string,
  bin: string,
  counts: (packed: number, line: number) => Counted = (accepted) => ({ accepted }),
) {
  const packed = await rows("shipment_lines", { shipment_id: shipmentId }, "id");
  return receiving.receive(
    c.helper,
    shipmentId,
    pv.receipt.parse({
      idempotency_key: `sample-count-${shipmentId}`,
      note: "Sample count",
      lines: packed.map((l, i) => ({
        shipment_line_id: l.id,
        bin_id: bin,
        ...counts(l.quantity, i),
      })),
    }),
  );
}
export const freight = (c: Crew, shipmentId: string, dollars: number, type = "freight") =>
  shipments.addCost(
    c.helper,
    shipmentId,
    pv.cost.parse({
      type,
      description: "Sample cost",
      currency: "USD",
      amount_minor: dollars * 100,
      cost_date: today(),
    }),
  );
export const landed = (c: Crew, shipmentId: string) =>
  costing.runLandedCost(c.owner, shipmentId, { finalize: true, absorb_losses: false });
export async function billFor(c: Crew, poId: string, day: string) {
  const po = await need(row("purchase_orders", { id: poId }), "The order");
  return bills.submit(
    c.helper,
    pv.bill.parse({
      purchase_order_id: poId,
      supplier_invoice_number: `SAMPLE-${po.number}`,
      invoice_date: day,
      lines: (await rows("po_lines", { purchase_order_id: poId }, "id")).map((l) => ({
        po_line_id: l.id,
        quantity: l.quantity,
        unit_cost_minor: l.unit_cost_minor,
      })),
    }),
  );
}
export const pay = (
  c: Crew,
  to: { bill_id?: string; purchase_order_id?: string },
  amount: number,
  day: string,
  key: string,
) =>
  bills.recordPayment(
    c.owner,
    pv.payment.parse({
      idempotency_key: key,
      bill_id: to.bill_id ?? null,
      purchase_order_id: to.purchase_order_id ?? null,
      amount_minor: amount,
      method: "Bank transfer",
      reference: "SAMPLE, no money moved",
      paid_on: day,
    }),
  );

export type Buyer = { name: string; city: [string, string, string]; email: string };
export const buyer = (n: number, name: string, city: [string, string, string], key: string): Buyer => ({
  name: `Sample ${name}`,
  city,
  email: `sample.${name.toLowerCase()}.${n + 1}.${key}@example.com`,
});
/** A paid order, told by the practice payment company in a signed message, on the day it is meant to have happened. */
export async function sell(
  who: Buyer,
  lines: { sku: string; title: string; quantity: number; unitPrice: number }[],
  at: Date,
) {
  const id = crypto.randomUUID(),
    when = at.toISOString(),
    [city, state, postal_code] = who.city,
    o = paidOrder({
      checkoutId: id,
      currency: "USD",
      customer: { email: who.email, name: who.name, phone: "" },
      address: {
        name: who.name,
        line1: "1 Sample St",
        line2: "",
        city,
        state,
        postal_code,
        country: "US",
        phone: "",
      } as never,
      lines,
    });
  const { raw, signature } = message(`${id}:paid`, {
    ...o,
    placedAt: when,
    updatedAt: when,
    payments: o.payments.map((p) => ({ ...p, processedAt: when })),
  });
  await checkout.practiceMessage(raw, signature);
  return need(row("orders", { channel: "practice", external_id: id }), "The order");
}
export type Reach = "paid" | "picking" | "packed" | "shipped" | "delivered";
const FAR: Reach[] = ["paid", "picking", "packed", "shipped", "delivered"];
export async function fulfil(c: Crew, orderId: string, until: Reach) {
  const reach = (s: Reach) => FAR.indexOf(until) >= FAR.indexOf(s);
  if (!reach("picking")) return null;
  await orders.step(c.helper, orderId, "picking", "");
  if (!reach("packed")) return null;
  await orders.step(c.helper, orderId, "packing", "");
  const lines = (await rows("order_lines", { order_id: orderId })).map((l) => ({
    order_line_id: l.id,
    quantity: l.quantity,
  }));
  const parcel = await orders.pack(c.helper, orderId, { lines });
  if (!reach("shipped")) return parcel;
  await orders.ship(c.helper, parcel.id, {
    carrier: "Sample Post",
    tracking_number: `SAMPLE-${parcel.number}`,
    tracking_url: "",
    shipping_cost_minor: 540,
  });
  if (reach("delivered")) await orders.deliver(c.helper, parcel.id);
  return parcel;
}
/** Asked, approved, back in the warehouse and looked at. The refund is a step of its own. */
export async function takeBack(
  c: Crew,
  orderId: string,
  bin: string,
  o: {
    reason: string;
    until: "requested" | "approved" | "inspected" | "refunded";
    damaged?: boolean;
    quantity?: number;
  },
) {
  const [line] = await rows("order_lines", { order_id: orderId }, "id"),
    quantity = o.quantity ?? 1,
    back = await orders.requestReturn(c.helper, orderId, {
      reason: o.reason,
      lines: [{ order_line_id: line!.id, quantity }],
    });
  if (o.until === "requested") return back;
  await orders.moveReturn(c.owner, back.id, "approved");
  if (o.until === "approved") return back;
  await orders.moveReturn(c.helper, back.id, "received");
  const [piece] = await rows("customer_return_lines", { return_id: back.id });
  await orders.inspectReturn(c.helper, back.id, {
    bin_id: bin,
    lines: [{ line_id: piece!.id, restocked: o.damaged ? 0 : quantity, damaged: o.damaged ? quantity : 0 }],
  });
  if (o.until === "refunded")
    await orders.requestRefund(c.owner, orderId, {
      idempotency_key: crypto.randomUUID(),
      amount_minor: line!.unit_price_minor * quantity,
      reason: o.reason,
      return_id: back.id,
    });
  return back;
}
