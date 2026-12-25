import { createHash } from "node:crypto";
import type { SiteLine } from "@alankara/shared/dto/site";
import { SYSTEM } from "@alankara/shared/types/actor";
import { formatMoney } from "@alankara/shared/utilities/money";
import { connected } from "@/config/env";
import * as practice from "@/integrations/checkout/practice";
import { shopifyCheckout } from "@/integrations/checkout/shopify";
import { ProviderError, type ChannelOrder } from "@/integrations/types";
import * as base from "@/repositories/base";
import { read, readPublic, write, type Tx } from "@/repositories/db";
import * as sales from "@/repositories/sales";
import * as stock from "@/repositories/stock";
import { AppError, conflict, invalid, notFound } from "@/utilities/errors";
import type { CheckoutInput, PracticePayment } from "@/validators/checkout";
import { business, defaultWarehouse } from "./common";
import { syncChannelOrder } from "./orders";
import { checkoutOf, load, optionText, pictureOf } from "./site";

/** The way from a cart to an order. The browser says what and how many; every price and every number comes from here. */
const HOURS = 2;
const CURRENCY = "USD";
type Wanted = { variant_id: string; quantity: number };
type Kept = { variant_id: string; quantity: number; unit_price_minor: number; sku: string; title: string };

/** Stops one visitor from asking too often. The address is kept only as a fingerprint, for two days. */
/** `name` is what our own website says about the visitor. `from` is the address the request really came from. */
export type Visitor = { name: string; from: string };
/**
 * Anyone can call the API directly and make up a name, so the real address has a limit of its own. It is wider,
 * because all visitors of the website arrive through a few of its servers.
 */
export async function limitVisitor(what: string, who: Visitor, most: number) {
  await limit(what, who.name, most);
  await limit(`${what}-from`, who.from, most * 25);
}
export async function limit(what: string, who: string, most: number) {
  const bucket = `${what}:${createHash("sha256").update(who).digest("hex").slice(0, 24)}`;
  if ((await write(SYSTEM, (tx) => sales.countVisit(tx, bucket))) > most)
    throw new AppError(429, "too_many", "That was too many tries. Wait an hour, then try again.");
}
type Catalog = Awaited<ReturnType<typeof load>>;
function priced(c: Catalog, wanted: Wanted[]) {
  const lines: SiteLine[] = [],
    gone: string[] = [];
  for (const w of wanted) {
    const item = c.every.find((i) => i.variants.some((v) => v.id === w.variant_id)),
      v = item?.variants.find((x) => x.id === w.variant_id);
    if (!item || !v) {
      gone.push(w.variant_id);
      continue;
    }
    lines.push({
      variant_id: v.id,
      slug: item.data.slug,
      name: item.data.name,
      options: optionText(c, v.options),
      sku: v.sku,
      image: pictureOf(item, v.id),
      quantity: w.quantity,
      price_minor: v.price,
      was_minor: v.was,
      buy: v.buy,
      most: v.buy === "ok" ? Math.min(v.free, 20) : 0,
    });
  }
  const ready = lines.length > 0 && !gone.length && lines.every((l) => l.buy === "ok" && l.quantity <= l.most);
  return {
    lines,
    gone,
    ready,
    currency: CURRENCY,
    subtotal_minor: lines.reduce((n, l) => n + (l.buy === "ok" ? (l.price_minor ?? 0) * l.quantity : 0), 0),
    checkout: checkoutOf(c.shop),
    shipping:
      checkoutOf(c.shop) === "practice"
        ? { title: practice.PRACTICE_SHIPPING.title, price_minor: practice.PRACTICE_SHIPPING.amount }
        : null,
  };
}
export const cart = (wanted: Wanted[]) => readPublic(async (tx) => priced(await load(tx), wanted));

/** Says in words what is wrong with a line, or nothing. */
function problem(l: SiteLine, expected?: number) {
  if (l.buy === "coming_soon") return `${l.name} is not on sale yet.`;
  if (l.buy === "sold_out" || (l.buy === "ok" && !l.most)) return `${l.name} is sold out.`;
  if (l.buy !== "ok") return `${l.name} cannot be bought right now.`;
  if (l.quantity > l.most) return `Only ${l.most} of ${l.name} left. You asked for ${l.quantity}.`;
  if (expected !== undefined && expected !== l.price_minor)
    return `The price of ${l.name} is now ${formatMoney(l.price_minor!, CURRENCY)}.`;
  return "";
}
const changed = (messages: string[]) =>
  new AppError(
    409,
    "cart_changed",
    messages.join(" "),
    messages.map((message) => ({ path: "lines", message })),
  );
const answer = (row: base.Row<"checkouts">) => ({ id: row.id, url: row.url, status: row.status });

/** Opens a payment page. The same key again gives the same checkout, so a double click makes one. */
export async function start(input: CheckoutInput, visitor: Visitor) {
  const known = await read(SYSTEM, (tx) => base.find(tx, "checkouts", { idempotency_key: input.key }));
  if (known?.url) return answer(known);
  await limitVisitor("checkout", visitor, 60);
  const c = await readPublic(load),
    now = priced(c, input.lines);
  if (!now.checkout) throw new AppError(409, "no_checkout", "This shop cannot take payments yet.");
  const wrong = [
    ...(now.gone.length ? ["Something in your cart is no longer on the website. It was taken out."] : []),
    ...now.lines.map((l) => problem(l, input.lines.find((x) => x.variant_id === l.variant_id)!.price_minor)),
  ].filter(Boolean);
  if (wrong.length) throw changed(wrong);
  const kept: Kept[] = now.lines.map((l) => ({
    variant_id: l.variant_id,
    quantity: l.quantity,
    unit_price_minor: l.price_minor!,
    sku: l.sku,
    title: l.options ? `${l.name}, ${l.options}` : l.name,
  }));
  const provider = now.checkout;
  const row = await write(SYSTEM, async (tx) => {
    const made = await base.insertOnce(tx, "checkouts", {
      provider,
      idempotency_key: input.key,
      lines: kept,
      currency: CURRENCY,
      subtotal_minor: now.subtotal_minor,
      expires_at: new Date(Date.now() + HOURS * 3600_000),
    });
    return made ?? (await base.find(tx, "checkouts", { idempotency_key: input.key }))!;
  });
  const opened = await open(row, kept, visitor);
  return answer(
    await write(SYSTEM, (tx) =>
      base.update(tx, "checkouts", row.id, { external_id: opened.externalId, url: opened.url }),
    ),
  );
}
async function open(row: base.Row<"checkouts">, kept: Kept[], visitor: Visitor) {
  const links = await read(SYSTEM, (tx) =>
    base.list(tx, "integration_mappings", {
      provider: "shopify",
      entity: "variant",
      internal_id: kept.map((l) => l.variant_id),
    }),
  );
  const request = {
    checkoutId: row.id,
    currency: row.currency,
    visitor: visitor.name === "unknown" ? "" : visitor.name,
    lines: kept.map((l) => ({
      variantId: l.variant_id,
      externalId: links.find((m) => m.internal_id === l.variant_id)?.external_id ?? null,
      quantity: l.quantity,
      unitPrice: l.unit_price_minor,
    })),
  };
  const provider = row.provider === "shopify" ? shopifyCheckout : practice.practiceCheckout;
  let r = await provider.create(request);
  if ("differs" in r) {
    // A sale that just began or ended here has not reached Shopify yet. Send it, then ask once more.
    await sendPrices(r.differs);
    r = await provider.create(request);
  }
  if ("differs" in r)
    throw new AppError(409, "price_differs", "The price is being updated. Wait a minute, then try again.");
  return r;
}
async function sendPrices(variantIds: string[]) {
  const { publishNow } = await import("./shopify");
  const rows = await read(SYSTEM, (tx) => base.list(tx, "variants", { id: variantIds }));
  for (const id of new Set(rows.map((v) => v.product_id))) await publishNow(id);
}

const alive = (row: base.Row<"checkouts">) =>
  row.status !== "expired" && (row.status === "paid" || row.expires_at > new Date());
/** What the thank-you page asks until the payment company's message has arrived. */
export const status = (id: string) =>
  read(SYSTEM, async (tx) => {
    const row = await base.find(tx, "checkouts", { id });
    if (!row) throw notFound("That checkout");
    const order = row.order_id ? await base.find(tx, "orders", { id: row.order_id }) : null;
    return {
      id: row.id,
      provider: row.provider,
      status: alive(row) ? row.status : ("expired" as const),
      error: row.error,
      currency: row.currency,
      subtotal_minor: row.subtotal_minor,
      shipping:
        row.provider === "practice"
          ? { title: practice.PRACTICE_SHIPPING.title, price_minor: practice.PRACTICE_SHIPPING.amount }
          : null,
      lines: (row.lines as Kept[]).map((l) => ({ ...l, unit_price_minor: Number(l.unit_price_minor) })),
      order: order && { number: order.external_name || order.number, total_minor: order.total_minor },
    };
  });

/** "Pays" in the practice checkout. It checks the shelf, then sends itself the message a payment company would send. */
export async function practicePay(id: string, input: PracticePayment, visitor: Visitor) {
  await limitVisitor("practice", visitor, 60);
  return write(SYSTEM, async (tx) => {
    if (connected.shopify() || !(await business(tx)).is_demo) throw notFound("That checkout");
    await base.advisoryLock(tx, `checkout:${id}`);
    const row = await base.lock(tx, "checkouts", id, "Checkout");
    if (row.provider !== "practice") throw notFound("That checkout");
    if (row.status === "paid") return { status: "paid" as const, message: "" };
    if (!alive(row)) throw conflict("This checkout has closed. Go back to your cart and start again.");
    if (input.result === "declined") {
      const error = "The practice card was declined. No money was taken. Your cart is still here.";
      await base.update(tx, "checkouts", id, { status: "failed", error });
      return { status: "failed" as const, message: error };
    }
    const kept = row.lines as Kept[],
      warehouse = await defaultWarehouse(tx);
    // Held in one fixed order until the order has its units, so two people cannot both buy the last piece.
    for (const l of [...kept].sort((a, b) => a.variant_id.localeCompare(b.variant_id)))
      await stock.lockStock(tx, l.variant_id, warehouse.id);
    const now = priced(await load(tx), kept),
      wrong = [
        ...(now.gone.length ? ["Something in your cart is no longer on the website."] : []),
        ...now.lines.map((l) => problem(l, kept.find((k) => k.variant_id === l.variant_id)!.unit_price_minor)),
      ].filter(Boolean);
    if (wrong.length) throw changed([...wrong, "Nothing was charged."]);
    const { raw, signature } = practice.message(
      `${id}:paid`,
      practice.paidOrder({
        checkoutId: id,
        currency: row.currency,
        customer: { email: input.email.toLowerCase(), name: input.address.name, phone: input.address.phone },
        address: input.address,
        lines: kept.map((l) => ({ sku: l.sku, title: l.title, quantity: l.quantity, unitPrice: l.unit_price_minor })),
      }),
    );
    await receive(tx, raw, signature);
    return { status: "paid" as const, message: "" };
  });
}
/** Handles one signed practice message. A repeat is recognised by its number and changes nothing. */
async function receive(tx: Tx, raw: string, signature: string) {
  const m = practice.verify(raw, signature);
  if (!m) throw new AppError(401, "bad_signature", "The signature is not valid.");
  if (!(await business(tx)).is_demo) throw notFound("That checkout");
  const row = await base.insertOnce(tx, "webhook_inbox", {
    provider: "practice",
    event_id: m.event,
    topic: `order:${m.order.externalId}`,
    payload: m.order,
    status: "processed",
    processed_at: new Date(),
  });
  if (!row) return { stored: false };
  await syncChannelOrder(tx, m.order, "practice");
  return { stored: true };
}
export const practiceMessage = (raw: string, signature: string) => write(SYSTEM, (tx) => receive(tx, raw, signature));

/** Gives practice money back, for a refund or a cancellation, the way a payment company would report it. */
export async function practiceRefund(
  tx: Tx,
  order: base.Row<"orders">,
  refund: { id: string; amount: number },
  cancel: boolean,
) {
  const [last] = await base.list(
    tx,
    "webhook_inbox",
    { provider: "practice", topic: `order:${order.external_id}` },
    "processed_at",
    true,
    1,
  );
  if (!last) throw new ProviderError("The practice payment of this order was not found.", false);
  if (refund.amount <= 0 && !cancel) throw invalid("Enter an amount to refund.");
  const { raw, signature } = practice.message(
    refund.id,
    practice.refundedOrder(last.payload as ChannelOrder, refund, cancel),
  );
  await receive(tx, raw, signature);
  return (await base.find(tx, "orders", { id: order.id }))!;
}
