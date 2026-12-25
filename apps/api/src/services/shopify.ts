import { connected, env } from "@/config/env";
import { shopify, verifyWebhook } from "@/integrations/shopify/adapter";
import { downloadUrls } from "@/integrations/supabase-admin";
import { ProviderError } from "@/integrations/types";
import * as base from "@/repositories/base";
import * as catalog from "@/repositories/catalog";
import * as integration from "@/repositories/integration";
import * as stock from "@/repositories/stock";
import { read, write, type Tx } from "@/repositories/db";
import type { SiteVersion } from "@alankara/shared/dto/site";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { AppError, conflict, invalid } from "@/utilities/errors";
import { toDecimal } from "@/utilities/money";
import { audit, defaultWarehouse, queue, recordFinancial, requireRole } from "./common";
import { optionWords } from "./products";
import { priceNow } from "./site-search";
import { completeRefund, syncChannelOrder } from "./orders";

const mapping = (entity: string, internalId: string) =>
  read(SYSTEM, (tx) => base.find(tx, "integration_mappings", { provider: "shopify", entity, internal_id: internalId }));
export function requireConnection() {
  if (!connected.shopify())
    throw new AppError(409, "not_connected", "Shopify is not connected. Add its settings to the environment first.");
}

export async function check(actor: Actor) {
  requireRole(actor, "sales");
  requireConnection();
  return shopify.check();
}
export function mapLocation(actor: Actor, input: { warehouse_id: string; location_id: string }) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    await integration.saveMapping(tx, "shopify", "location", input.warehouse_id, input.location_id);
    await audit(tx, actor, "shopify.location_mapped", "warehouse", input.warehouse_id, input);
    return { ok: true };
  });
}
/** Checks a product is ready, then queues it. The result shows on the product once Shopify answers. */
export function requestPublish(actor: Actor, productId: string) {
  requireRole(actor, "sales");
  requireConnection();
  return write(actor, async (tx) => {
    const p = await base.lock(tx, "products", productId);
    const variants = await base.list(tx, "variants", { product_id: productId, active: true });
    if (p.compliance_status !== "cleared") throw conflict("Clear the import compliance check on this product first.");
    if (!variants.length || variants.some((v) => !v.price_minor))
      throw conflict("Set a selling price for every variant first.");
    const warehouse = await defaultWarehouse(tx);
    if (
      !(await base.find(tx, "integration_mappings", {
        provider: "shopify",
        entity: "location",
        internal_id: warehouse.id,
      }))
    )
      throw conflict("Link your warehouse to a Shopify location first.");
    if (p.status === "draft") await base.update(tx, "products", productId, { status: "active" });
    if (
      !(await base.find(tx, "outbox", {
        type: "product.publish",
        status: "pending",
        payload: { product_id: productId },
      }))
    )
      await queue(tx, "shopify", "product.publish", `product:${productId}:${crypto.randomUUID()}`, {
        product_id: productId,
      });
    await audit(tx, actor, "product.publish_requested", "product", productId);
    return { queued: true };
  });
}
/** What may be sold: on the shelf, minus held for orders, minus the units you keep back. */
async function freeToSell(tx: Tx, variantId: string, warehouseId: string) {
  const v = await base.find(tx, "variants", { id: variantId });
  return Math.max(0, (await stock.availableTotal(tx, variantId, warehouseId)) - (v?.safety_stock ?? 0));
}
export async function publishNow(productId: string): Promise<string> {
  const d = await read(SYSTEM, async (tx) => {
    const p = (await base.find(tx, "products", { id: productId }))!;
    const live = await catalog.live(tx, "product", productId),
      site = live?.data as SiteVersion | undefined,
      fields = site ? await catalog.fields(tx, "product") : [];
    // A product with published versions goes to Shopify as customers see it, never as its unfinished draft.
    const variants = (await base.list(tx, "variants", { product_id: productId, active: true }, "sku")).flatMap((v) => {
      if (!site) return [v];
      const shown = site.variants.find((x) => x.id === v.id);
      if (!shown?.price_minor) return [];
      return [
        {
          ...v,
          title: shown.title,
          attributes: optionWords(shown.options, fields),
          price_minor: priceNow(shown).price,
          weight_g: shown.weight_g,
        },
      ];
    });
    const warehouse = await defaultWarehouse(tx);
    const link = async (entity: string, id: string) =>
      base.find(tx, "integration_mappings", { provider: "shopify", entity, internal_id: id });
    const location = await link("location", warehouse.id);
    if (!location) throw new ProviderError("Link your warehouse to a Shopify location first.", false);
    const images = await catalog.photos(tx, productId);
    const hidden = site && (p.web_status !== "published" || site.mode === "coming_soon");
    return {
      p: site
        ? { ...p, name: site.name, description: site.description, brand: site.brand, origin_country: site.origin }
        : p,
      hidden: Boolean(hidden),
      product: await link("product", productId),
      location: location.external_id,
      images,
      variants: await Promise.all(
        variants.map(async (v) => ({
          v,
          link: await link("variant", v.id),
          available: await freeToSell(tx, v.id, warehouse.id),
        })),
      ),
    };
  });
  // Photos are sent only when the set changed, because Shopify would otherwise import them again.
  const fingerprint = d.images.map((i) => i.document_id).join(",");
  const urls =
    fingerprint !== (d.product?.data.images ?? "")
      ? await downloadUrls(
          d.images.map((i) => i.path),
          3600,
        )
      : null;
  const result = await shopify.publish({
    externalId: d.product?.external_id ?? null,
    title: d.p.name,
    description: d.p.description,
    category: d.p.category,
    brand: d.p.brand,
    origin: d.p.origin_country,
    hsCode: d.p.hs_code,
    status: d.p.status === "archived" || d.hidden ? "ARCHIVED" : "ACTIVE",
    locationId: d.location,
    images:
      urls && d.images.length
        ? d.images.filter((i) => urls[i.path]).map((i) => ({ url: urls[i.path]!, alt: i.alt || d.p.name }))
        : null,
    variants: d.variants.map(({ v, link, available }) => ({
      id: v.id,
      externalId: link?.external_id ?? null,
      sku: v.sku,
      barcode: v.barcode,
      attributes: v.attributes as Record<string, string>,
      title: v.title,
      price: toDecimal(v.price_minor!),
      weightGrams: v.weight_g,
      available: Math.max(0, available),
    })),
  });
  await write(SYSTEM, async (tx) => {
    await integration.saveMapping(tx, "shopify", "product", productId, result.productId, { images: fingerprint });
    for (const { v, link, available } of d.variants) {
      const made = result.variants.find((x) => x.sku === v.sku);
      if (!made) throw new ProviderError(`Shopify did not return the variant ${v.sku}.`, false);
      await integration.saveMapping(tx, "shopify", "variant", v.id, made.id);
      await integration.saveMapping(
        tx,
        "shopify",
        "inventory_item",
        v.id,
        made.inventoryItemId,
        link ? {} : { last_known: Math.max(0, available) },
      );
      await queue(tx, "shopify", "inventory.push", `inventory:${v.id}:${crypto.randomUUID()}`, { variant_id: v.id });
    }
    await audit(tx, SYSTEM, "product.published", "product", productId, { shopify_product: result.productId });
  });
  return result.productId;
}
/**
 * Makes Shopify's free quantity equal ours. The number sent is a total, never a difference, so a sale that both sides
 * already counted is not taken twice. If Shopify's number moved without us, new orders are imported before writing.
 */
async function pushInventory(variantId: string, key: string): Promise<string> {
  const item = await mapping("inventory_item", variantId);
  if (!item) return "not published";
  const warehouse = await read(SYSTEM, defaultWarehouse);
  const location = await mapping("location", warehouse.id);
  if (!location) throw new ProviderError("Link your warehouse to a Shopify location first.", false);
  const wanted = () => read(SYSTEM, async (tx) => freeToSell(tx, variantId, warehouse.id));
  for (let attempt = 0; attempt < 3; attempt++) {
    let actual = await shopify.getAvailable(item.external_id, location.external_id);
    if (actual !== null && actual !== item.data.last_known && actual !== (await wanted())) {
      await importRecent(24);
      actual = await shopify.getAvailable(item.external_id, location.external_id);
    }
    const target = await wanted();
    if (
      actual === target ||
      (await shopify.setAvailable(item.external_id, location.external_id, actual, target, `${key}-${attempt}`)) === "ok"
    ) {
      await write(SYSTEM, (tx) =>
        integration.saveMapping(tx, "shopify", "inventory_item", variantId, item.external_id, { last_known: target }),
      );
      return `available ${target}`;
    }
  }
  throw new ProviderError("Shopify's quantity kept changing. It will be tried again.");
}
export async function importOrder(externalId: string) {
  const order = await shopify.getOrder(externalId);
  if (!order) throw new ProviderError("Shopify has no order with that number.", false);
  return write(SYSTEM, (tx) => syncChannelOrder(tx, order));
}
export async function importRecent(hours: number) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  const ids = await shopify.ordersUpdatedSince(since);
  let created = 0;
  for (const id of ids) if ((await importOrder(id)).created) created++;
  return { checked: ids.length, created };
}
/** Sends one queued change to Shopify and returns Shopify's reference. */
export async function deliver(row: base.Row<"outbox">): Promise<string> {
  const p = row.payload as Record<string, never>;
  switch (row.type) {
    case "product.publish":
      return publishNow(p.product_id!);
    case "inventory.push":
      return pushInventory(p.variant_id!, row.id);
    case "order.cancel":
      await shopify.cancel(p.external_id!, p.note ?? "");
      return "cancellation accepted";
    case "fulfillment.create": {
      const f = (await read(SYSTEM, (tx) => base.find(tx, "fulfillments", { id: p.fulfillment_id })))!;
      const done = await mapping("fulfillment", f.id);
      if (done) return done.external_id;
      const id = await shopify.fulfill(
        p.order_external_id!,
        p.lines!,
        { company: f.carrier, number: f.tracking_number, url: f.tracking_url },
        Boolean(p.notify),
      );
      await write(SYSTEM, (tx) => integration.saveMapping(tx, "shopify", "fulfillment", f.id, id));
      return id;
    }
    case "fulfillment.tracking":
    case "fulfillment.delivered": {
      const link = await mapping("fulfillment", p.fulfillment_id!);
      if (!link) throw new ProviderError("Waiting until Shopify has this parcel.");
      if (row.type === "fulfillment.delivered") await shopify.markDelivered(link.external_id);
      else {
        const f = (await read(SYSTEM, (tx) => base.find(tx, "fulfillments", { id: p.fulfillment_id })))!;
        await shopify.updateTracking(link.external_id, {
          company: f.carrier,
          number: f.tracking_number,
          url: f.tracking_url,
        });
      }
      return link.external_id;
    }
    case "refund.create": {
      const { refund, order } = await write(SYSTEM, async (tx) => {
        let refund = await base.lock(tx, "refunds", p.refund_id!);
        if (["requested", "failed"].includes(refund.status))
          refund = await base.setStatus(tx, "refunds", refund.id, "processing");
        return { refund, order: (await base.find(tx, "orders", { id: refund.order_id }))! };
      });
      if (refund.status === "completed") return refund.external_id ?? "completed";
      try {
        const id = await shopify.refund(
          order.external_id!,
          toDecimal(refund.amount_minor),
          refund.currency,
          refund.reason,
          refund.id,
        );
        await write(SYSTEM, async (tx) => {
          const locked = await base.lock(tx, "orders", order.id);
          if (!(await base.find(tx, "refunds", { external_id: id })))
            await base.update(tx, "refunds", refund.id, { external_id: id });
          await completeRefund(tx, locked, id, refund.amount_minor);
        });
        return id;
      } catch (e) {
        if (e instanceof ProviderError && !e.retryable)
          await write(SYSTEM, async (tx) => {
            const r = await base.lock(tx, "refunds", refund.id);
            if (r.status === "processing")
              await base.setStatus(tx, "refunds", r.id, "failed", "", { error: e.message });
          });
        throw e;
      }
    }
    default:
      throw new ProviderError(`Unknown change ${row.type}`, false);
  }
}
/** Stores a verified message and nothing more, so Shopify gets its answer fast. Repeats are recognised by their delivery ID. */
export async function acceptWebhook(raw: Buffer, headers: Headers): Promise<{ stored: boolean }> {
  if (!connected.shopify()) throw new AppError(503, "not_connected", "Shopify is not connected.");
  if (!verifyWebhook(raw, headers.get("x-shopify-hmac-sha256") ?? "", env().SHOPIFY_CLIENT_SECRET!))
    throw new AppError(401, "bad_signature", "The signature is not valid.");
  if (headers.get("x-shopify-shop-domain") !== env().SHOPIFY_SHOP)
    throw new AppError(401, "wrong_shop", "This message is from another shop.");
  const id = headers.get("x-shopify-webhook-id"),
    topic = headers.get("x-shopify-topic");
  if (!id || !topic) throw invalid("The message has no ID or topic.");
  const body = JSON.parse(raw.toString("utf8")) as { id?: number; order_id?: number; admin_graphql_api_id?: string };
  // Only references are kept. Customer details are read from Shopify when the message is handled.
  const row = await write(SYSTEM, (tx) =>
    base.insertOnce(tx, "webhook_inbox", {
      provider: "shopify",
      event_id: id,
      topic,
      payload: { id: body.id ?? null, order_id: body.order_id ?? null, gid: body.admin_graphql_api_id ?? null },
    }),
  );
  return { stored: Boolean(row) };
}
export async function handleWebhook(row: base.Row<"webhook_inbox">): Promise<"processed" | "ignored"> {
  const p = row.payload as { id: number | null; order_id: number | null; gid: string | null };
  if (row.topic.startsWith("orders/") || row.topic === "refunds/create" || row.topic === "returns/request") {
    let orderId = row.topic.startsWith("orders/") ? p.id : p.order_id;
    if (!orderId && row.topic === "returns/request") {
      await importRecent(1);
      return "processed";
    }
    orderId = Number(orderId);
    if (!orderId) return "ignored";
    await importOrder(`gid://shopify/Order/${orderId}`);
    return "processed";
  }
  if (row.topic === "products/delete") {
    await write(SYSTEM, async (tx) => {
      const m = await base.find(tx, "integration_mappings", {
        provider: "shopify",
        entity: "product",
        external_id: `gid://shopify/Product/${p.id}`,
      });
      if (m) {
        await integration.dropMappings(tx, "shopify", m.internal_id);
        await audit(tx, SYSTEM, "product.removed_in_shopify", "product", m.internal_id);
      }
    });
    return "processed";
  }
  if (row.topic === "app/uninstalled") {
    await write(SYSTEM, (tx) => audit(tx, SYSTEM, "shopify.app_uninstalled", "integration", "shopify"));
    return "processed";
  }
  return "ignored";
}
export async function registerWebhooks(actor: Actor) {
  requireRole(actor, "sales");
  requireConnection();
  const added = await shopify.registerWebhooks(`${env().API_URL}/api/v1/webhooks/shopify`);
  await write(actor, (tx) => audit(tx, actor, "shopify.webhooks_registered", "integration", "shopify", { added }));
  return { added };
}
export async function importPayouts() {
  const payouts = await shopify.payouts();
  let recorded = 0;
  for (const p of payouts)
    await write(SYSTEM, async (tx) => {
      await base.advisoryLock(tx, `payout:${p.externalId}`);
      const values = {
        status: p.status,
        currency: p.currency,
        net_minor: p.net,
        gross_minor: p.gross,
        fees_minor: p.fees,
        issued_on: p.issuedOn,
        summary: p.summary,
      };
      const old = await base.find(tx, "payouts", { provider: "shopify", external_id: p.externalId });
      const row = old
        ? await base.update(tx, "payouts", old.id, values)
        : await base.insert(tx, "payouts", { ...values, external_id: p.externalId });
      if (p.status === "paid" && old?.status !== "paid") {
        recorded++;
        await recordFinancial(tx, {
          type: "shopify.payout.received",
          sourceType: "payout",
          sourceId: row.id,
          key: row.id,
          date: p.issuedOn,
          currency: p.currency,
          amount: p.net,
          lines: [
            { description: "Gross", amount_minor: p.gross },
            { description: "Fees", amount_minor: -p.fees },
          ],
          refs: { payout: p.externalId },
        });
      }
    });
  return { checked: payouts.length, recorded };
}
/** Compares both sides product by product and queues a correction for each difference. */
export async function reconcileInventory() {
  const [rows, warehouse] = await read(
    SYSTEM,
    async (tx) => [await integration.mappedStock(tx), await defaultWarehouse(tx)] as const,
  );
  const location = await mapping("location", warehouse.id);
  if (!location) return { checked: 0, different: [] };
  const different: { sku: string; shopify: number | null; alankara: number }[] = [];
  for (const r of rows) {
    const theirs = await shopify.getAvailable(r.external_id, location.external_id);
    const ours = await read(SYSTEM, (tx) => freeToSell(tx, r.variant_id, warehouse.id));
    if (theirs === ours) continue;
    different.push({ sku: r.sku, shopify: theirs, alankara: ours });
    await write(SYSTEM, (tx) =>
      queue(tx, "shopify", "inventory.push", `inventory:${r.variant_id}:${crypto.randomUUID()}`, {
        variant_id: r.variant_id,
      }),
    );
  }
  return { checked: rows.length, different };
}
