/** What the services need from outside systems. Any provider that fits one of these can be swapped in. */
export type Address = {
  name?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  phone?: string;
};
export type ChannelOrder = {
  externalId: string;
  name: string;
  placedAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  financialStatus: "pending" | "authorized" | "partially_paid" | "paid" | "partially_refunded" | "refunded" | "voided";
  currency: string;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  paid: number;
  fees: number;
  /** Our own checkout, when the cart started on our website. */
  checkoutId: string | null;
  shippingMethod: string;
  payments: {
    externalId: string;
    kind: "authorization" | "capture" | "sale" | "refund" | "void";
    status: "pending" | "success" | "failure" | "error";
    amount: number;
    method: string;
    message: string;
    processedAt: string;
  }[];
  customer: { email: string; name: string; phone: string };
  address: Address;
  billing: Address;
  lines: {
    externalId: string;
    variantExternalId: string | null;
    sku: string;
    title: string;
    quantity: number;
    currentQuantity: number;
    unitPrice: number;
    discount: number;
    tax: number;
  }[];
  refunds: { externalId: string; amount: number; createdAt: string }[];
  returns: { externalId: string; reason: string; lines: { externalLineId: string; quantity: number }[] }[];
};
export type PublishProduct = {
  externalId: string | null;
  title: string;
  description: string;
  category: string;
  brand: string;
  origin: string;
  hsCode: string;
  status: "ACTIVE" | "ARCHIVED";
  locationId: string;
  images: { url: string; alt: string }[] | null;
  variants: {
    id: string;
    externalId: string | null;
    sku: string;
    barcode: string | null;
    attributes: Record<string, string>;
    title: string;
    price: string;
    weightGrams: number;
    available: number;
  }[];
};
export type Payout = {
  externalId: string;
  status: string;
  currency: string;
  net: number;
  gross: number;
  fees: number;
  issuedOn: string;
  summary: object;
};
export interface SalesChannel {
  check(): Promise<{ name: string; locations: { id: string; name: string }[] }>;
  publish(
    p: PublishProduct,
  ): Promise<{ productId: string; variants: { sku: string; id: string; inventoryItemId: string }[] }>;
  getAvailable(inventoryItemId: string, locationId: string): Promise<number | null>;
  /** Compare-and-set: "stale" means someone else changed the number first, so nothing was written. */
  setAvailable(
    inventoryItemId: string,
    locationId: string,
    from: number | null,
    to: number,
    key: string,
  ): Promise<"ok" | "stale">;
  getOrder(externalId: string): Promise<ChannelOrder | null>;
  ordersUpdatedSince(since: string): Promise<string[]>;
  fulfill(
    orderId: string,
    lines: { externalLineId: string; quantity: number }[],
    tracking: { company: string; number: string; url: string },
    notify: boolean,
  ): Promise<string>;
  updateTracking(fulfillmentId: string, tracking: { company: string; number: string; url: string }): Promise<void>;
  markDelivered(fulfillmentId: string): Promise<void>;
  refund(orderId: string, amount: string, currency: string, note: string, key: string): Promise<string>;
  cancel(orderId: string, note: string): Promise<void>;
  payouts(): Promise<Payout[]>;
  registerWebhooks(url: string): Promise<string[]>;
}
export type Cart = {
  checkoutId: string;
  currency: string;
  /** `externalId` is the provider's own number for the variant, when it has one. */
  lines: { variantId: string; externalId: string | null; quantity: number; unitPrice: number }[];
  /** The visitor's address on the network, which Shopify asks for to stop abuse. */
  visitor: string;
};
/** Takes a cart to a payment page. What happens there comes back as a signed message, never through this answer. */
export interface CheckoutProvider {
  /** `differs` names the variants whose price is not ours there. No page is opened for them. */
  create(cart: Cart): Promise<{ externalId: string; url: string } | { differs: string[] }>;
}
export interface AccountingSystem {
  send(event: Record<string, unknown>): Promise<{ reference: string }>;
  lookup(eventId: string): Promise<{ reference: string } | null>;
}
export type Rate = {
  id: string;
  provider: string;
  service: string;
  amountMinor: number;
  currency: string;
  days: number | null;
};
export interface ShippingProvider {
  rates(p: {
    from: Address;
    to: Address;
    weightGrams: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
  }): Promise<Rate[]>;
  buy(rateId: string): Promise<{ externalId: string; trackingNumber: string; trackingUrl: string; labelUrl: string }>;
}
export interface EmailProvider {
  send(m: {
    to: string;
    subject: string;
    paragraphs: string[];
    link?: { label: string; url: string };
    from?: string;
    key: string;
  }): Promise<{ reference: string }>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public retryable = true,
  ) {
    super(message);
  }
}
export async function call(
  url: string,
  init: RequestInit,
  name: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), redirect: "error" });
  } catch (e) {
    throw new ProviderError(`${name} could not be reached (${(e as Error).name}).`);
  }
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    /* a page of HTML is reported by its status below */
  }
  if (!res.ok) {
    const detail = typeof body.message === "string" ? body.message : typeof body.error === "string" ? body.error : "";
    throw new ProviderError(
      `${name} answered ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      res.status >= 500 || res.status === 429 || res.status === 408,
    );
  }
  return { status: res.status, body };
}
