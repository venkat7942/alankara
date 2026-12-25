import { createHmac, timingSafeEqual } from "node:crypto";
import { env, providerUrl } from "@/config/env";
import { parseDecimal } from "@/utilities/money";
import { call, ProviderError, type ChannelOrder, type SalesChannel } from "../types";
import * as q from "./queries";

type Money = { shopMoney: { amount: string; currencyCode: string } };
type UserError = { field?: string[] | null; message: string; code?: string | null };
let token: { value: string; until: number } | undefined;
const root = () => providerUrl("shopify", `https://${env().SHOPIFY_SHOP}`);

/** Access tokens for our own store come from the app's ID and secret, and last a day. */
async function accessToken(): Promise<string> {
  if (token && token.until > Date.now()) return token.value;
  const { body } = await call(
    `${root()}/admin/oauth/access_token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: env().SHOPIFY_CLIENT_ID!,
        client_secret: env().SHOPIFY_CLIENT_SECRET!,
      }),
    },
    "Shopify sign-in",
  );
  if (typeof body.access_token !== "string") throw new ProviderError("Shopify did not return an access token.", false);
  token = { value: body.access_token, until: Date.now() + (Number(body.expires_in ?? 3600) - 300) * 1000 };
  return token.value;
}
async function gql<T>(query: string, variables: object = {}): Promise<T> {
  const { body } = await call(
    `${root()}/admin/api/${env().SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await accessToken() },
      body: JSON.stringify({ query, variables }),
    },
    "Shopify",
  );
  const errors = body.errors as { message: string; extensions?: { code?: string } }[] | undefined;
  if (errors?.length)
    throw new ProviderError(
      `Shopify: ${errors
        .map((e) => e.message)
        .join("; ")
        .slice(0, 400)}`,
      errors.some((e) => e.extensions?.code === "THROTTLED"),
    );
  return body.data as T;
}
const refuse = (errors: UserError[] | undefined) => {
  if (errors?.length)
    throw new ProviderError(
      `Shopify: ${errors
        .map((e) => e.message)
        .join("; ")
        .slice(0, 400)}`,
      false,
    );
};
const minor = (m: Money) => parseDecimal(m.shopMoney.amount);
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** True only when the signature matches the exact bytes Shopify sent. */
export function verifyWebhook(raw: Buffer, signature: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
type ShopAddress = {
  name: string;
  address1: string;
  address2: string;
  city: string;
  provinceCode: string;
  zip: string;
  countryCodeV2: string;
  phone: string;
};
type OrderNode = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  currencyCode: string;
  email: string | null;
  phone: string | null;
  subtotalPriceSet: Money;
  totalDiscountsSet: Money;
  totalShippingPriceSet: Money;
  totalTaxSet: Money | null;
  totalPriceSet: Money;
  totalReceivedSet: Money;
  customer: { displayName: string; defaultPhoneNumber: { phoneNumber: string } | null } | null;
  customAttributes: { key: string; value: string | null }[];
  shippingLine: { title: string } | null;
  billingAddress: ShopAddress | null;
  shippingAddress: ShopAddress | null;
  lineItems: {
    nodes: {
      id: string;
      sku: string | null;
      title: string;
      variantTitle: string | null;
      quantity: number;
      currentQuantity: number;
      originalUnitPriceSet: Money;
      priceAfterAllDiscountsBeforeTaxesSet: Money;
      taxLines: { priceSet: Money }[];
      variant: { id: string } | null;
    }[];
    pageInfo: { hasNextPage: boolean };
  };
  transactions: {
    id: string;
    kind: string;
    status: string;
    gateway: string | null;
    processedAt: string | null;
    errorCode: string | null;
    amountSet: Money;
    paymentDetails: { company?: string | null } | null;
    fees: { amount: { amount: string } }[];
  }[];
  refunds: { id: string; createdAt: string; totalRefundedSet: Money }[];
  returns: {
    nodes: {
      id: string;
      status: string;
      returnLineItems: {
        nodes: {
          quantity?: number;
          returnReasonNote?: string;
          fulfillmentLineItem?: { lineItem: { id: string } } | null;
        }[];
      };
    }[];
  };
};
const addressOf = (a: ShopAddress | null) =>
  a
    ? {
        name: a.name,
        line1: a.address1,
        line2: a.address2 ?? "",
        city: a.city,
        state: a.provinceCode,
        postal_code: a.zip,
        country: a.countryCodeV2,
        phone: a.phone ?? "",
      }
    : {};
/** Shopify has more kinds and results than we keep. Those that only announce something are left out. */
const KINDS = ["authorization", "capture", "sale", "refund", "void"] as const,
  RESULTS = ["pending", "success", "failure", "error"] as const;
function paymentsOf(o: OrderNode): ChannelOrder["payments"] {
  return o.transactions.flatMap((t) => {
    const kind = KINDS.find((k) => k === t.kind.toLowerCase()),
      status = RESULTS.find((k) => k === t.status.toLowerCase());
    if (!kind || !status) return [];
    return [
      {
        externalId: t.id,
        kind,
        status,
        amount: minor(t.amountSet),
        method: t.paymentDetails?.company || t.gateway || "",
        message: (t.errorCode ?? "").toLowerCase().replaceAll("_", " "),
        processedAt: t.processedAt ?? o.createdAt,
      },
    ];
  });
}
/** Written on the cart by our website, so the order finds its checkout again. */
export const CHECKOUT_KEY = "alankara_checkout";
function normalize(o: OrderNode): ChannelOrder {
  if (o.lineItems.pageInfo.hasNextPage)
    throw new ProviderError(`Order ${o.name} has more than 100 lines. Handle it in Shopify.`, false);
  const a = o.shippingAddress;
  const status = (o.displayFinancialStatus ?? "PENDING").toLowerCase();
  return {
    externalId: o.id,
    name: o.name,
    placedAt: o.createdAt,
    updatedAt: o.updatedAt,
    cancelledAt: o.cancelledAt,
    financialStatus: (status === "expired" ? "voided" : status) as ChannelOrder["financialStatus"],
    currency: o.currencyCode,
    subtotal: minor(o.subtotalPriceSet),
    discount: minor(o.totalDiscountsSet),
    shipping: minor(o.totalShippingPriceSet),
    tax: o.totalTaxSet ? minor(o.totalTaxSet) : 0,
    total: minor(o.totalPriceSet),
    paid: minor(o.totalReceivedSet),
    fees: o.transactions
      .filter((t) => t.status === "SUCCESS")
      .reduce((n, t) => n + t.fees.reduce((m, f) => m + parseDecimal(f.amount.amount), 0), 0),
    customer: {
      email: (o.email ?? "").toLowerCase(),
      name: o.customer?.displayName ?? a?.name ?? "",
      phone: o.phone ?? o.customer?.defaultPhoneNumber?.phoneNumber ?? "",
    },
    address: addressOf(a),
    billing: addressOf(o.billingAddress),
    checkoutId: o.customAttributes.find((x) => x.key === CHECKOUT_KEY)?.value ?? null,
    shippingMethod: o.shippingLine?.title ?? "",
    payments: paymentsOf(o),
    lines: o.lineItems.nodes.map((l) => ({
      externalId: l.id,
      variantExternalId: l.variant?.id ?? null,
      sku: l.sku ?? "",
      title: l.variantTitle ? `${l.title}, ${l.variantTitle}` : l.title,
      quantity: l.quantity,
      currentQuantity: l.currentQuantity,
      unitPrice: minor(l.originalUnitPriceSet),
      discount: minor(l.originalUnitPriceSet) * l.quantity - minor(l.priceAfterAllDiscountsBeforeTaxesSet),
      tax: l.taxLines.reduce((n, t) => n + minor(t.priceSet), 0),
    })),
    refunds: o.refunds
      .map((r) => ({ externalId: r.id, amount: minor(r.totalRefundedSet), createdAt: r.createdAt }))
      .filter((r) => r.amount > 0),
    returns: o.returns.nodes
      .filter((r) => !["CANCELED", "DECLINED"].includes(r.status))
      .map((r) => ({
        externalId: r.id,
        reason:
          r.returnLineItems.nodes
            .map((l) => l.returnReasonNote)
            .filter(Boolean)
            .join("; ") || "Requested in Shopify",
        lines: r.returnLineItems.nodes
          .filter((l) => l.fulfillmentLineItem)
          .map((l) => ({ externalLineId: l.fulfillmentLineItem!.lineItem.id, quantity: l.quantity! })),
      })),
  };
}
async function collectionFor(category: string): Promise<string> {
  const found = await gql<{ collectionByIdentifier: { id: string } | null }>(q.COLLECTION, { handle: slug(category) });
  if (found.collectionByIdentifier) return found.collectionByIdentifier.id;
  const made = await gql<{ collectionCreate: { collection: { id: string } | null; userErrors: UserError[] } }>(
    q.COLLECTION_CREATE,
    { collection: { title: category, handle: slug(category) } },
  );
  refuse(made.collectionCreate.userErrors);
  await publishToWebsite(made.collectionCreate.collection!.id);
  return made.collectionCreate.collection!.id;
}
/**
 * Puts something in the channel of our own website only. Shopify's Online Store would be a second public shop, where a
 * product taken off our website could still be bought.
 */
async function publishToWebsite(id: string) {
  const { publications } = await gql<{
    publications: {
      nodes: {
        id: string;
        channels: { nodes: { name: string; handle: string; app: { title: string; handle: string | null } }[] };
      }[];
    };
  }>(q.PUBLICATIONS);
  const ours = publications.nodes.find((p) =>
    p.channels.nodes.some((c) => [c.name, c.handle, c.app.title, c.app.handle].some((x) => /headless/i.test(x ?? ""))),
  );
  if (!ours) throw new ProviderError("Add the Headless sales channel in Shopify first, then try again.", false);
  const r = await gql<{ publishablePublish: { userErrors: UserError[] } }>(q.PUBLISH, {
    id,
    input: [{ publicationId: ours.id }],
  });
  refuse(r.publishablePublish.userErrors);
}
export const shopify: SalesChannel = {
  async check() {
    const d = await gql<{
      shop: { name: string };
      locations: { nodes: { id: string; name: string; isActive: boolean }[] };
    }>(q.CHECK);
    return {
      name: d.shop.name,
      locations: d.locations.nodes.filter((l) => l.isActive).map(({ id, name }) => ({ id, name })),
    };
  },
  async publish(p) {
    const names = [...new Set(p.variants.flatMap((v) => Object.keys(v.attributes)))];
    const optionValues = (v: (typeof p.variants)[number]) =>
      names.length
        ? names.map((n) => ({ optionName: n, name: v.attributes[n] ?? "Standard" }))
        : [{ optionName: "Title", name: v.title === "Default" ? "Default Title" : v.title }];
    const all = p.variants.flatMap(optionValues);
    const html = p.description
      .split(/\n+/)
      .filter(Boolean)
      .map((t) => `<p>${t.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`)
      .join("");
    const d = await gql<{
      productSet: {
        product: {
          id: string;
          variants: { nodes: { id: string; sku: string; inventoryItem: { id: string } }[] };
        } | null;
        userErrors: UserError[];
      };
    }>(q.PRODUCT_SET, {
      identifier: p.externalId ? { id: p.externalId } : null,
      input: {
        title: p.title,
        descriptionHtml: html,
        productType: p.category,
        vendor: p.brand || undefined,
        status: p.status,
        tags: p.category ? [p.category] : [],
        // Collections and opening stock are set once. Later changes made in Shopify to collections are kept; stock is sent separately.
        ...(p.externalId || !p.category ? {} : { collections: [await collectionFor(p.category)] }),
        ...(p.images
          ? { files: p.images.map((i) => ({ originalSource: i.url, alt: i.alt, contentType: "IMAGE" })) }
          : {}),
        productOptions: [...new Set(all.map((o) => o.optionName))].map((name) => ({
          name,
          values: [...new Set(all.filter((o) => o.optionName === name).map((o) => o.name))].map((n) => ({ name: n })),
        })),
        variants: p.variants.map((v) => ({
          ...(v.externalId
            ? { id: v.externalId }
            : { inventoryQuantities: [{ locationId: p.locationId, name: "available", quantity: v.available }] }),
          optionValues: optionValues(v),
          price: v.price,
          sku: v.sku,
          ...(v.barcode ? { barcodes: [{ value: v.barcode }] } : {}),
          inventoryPolicy: "DENY",
          inventoryItem: {
            sku: v.sku,
            tracked: true,
            requiresShipping: true,
            countryCodeOfOrigin: p.origin || undefined,
            harmonizedSystemCode: p.hsCode.replace(/\D/g, "") || undefined,
            measurement: { weight: { value: v.weightGrams, unit: "GRAMS" } },
          },
        })),
      },
    });
    refuse(d.productSet.userErrors);
    const product = d.productSet.product!;
    if (p.status === "ACTIVE") await publishToWebsite(product.id);
    return {
      productId: product.id,
      variants: product.variants.nodes.map((v) => ({ sku: v.sku, id: v.id, inventoryItemId: v.inventoryItem.id })),
    };
  },
  async getAvailable(id, location) {
    const d = await gql<{ inventoryItem: { inventoryLevel: { quantities: { quantity: number }[] } | null } | null }>(
      q.AVAILABLE,
      { id, location },
    );
    if (!d.inventoryItem) throw new ProviderError("This product no longer exists in Shopify. Publish it again.", false);
    return d.inventoryItem.inventoryLevel?.quantities[0]?.quantity ?? null;
  },
  async setAvailable(item, location, from, to, key) {
    if (from === null) {
      const a = await gql<{ inventoryActivate: { userErrors: UserError[] } }>(q.ACTIVATE, {
        item,
        location,
        available: to,
        key,
      });
      refuse(a.inventoryActivate.userErrors);
      return "ok";
    }
    const d = await gql<{ inventorySetQuantities: { userErrors: UserError[] } }>(q.SET_AVAILABLE, {
      key,
      input: {
        name: "available",
        reason: "correction",
        referenceDocumentUri: `alankara://inventory/${key}`,
        quantities: [{ inventoryItemId: item, locationId: location, quantity: to, changeFromQuantity: from }],
      },
    });
    const errors = d.inventorySetQuantities.userErrors;
    if (errors.some((e) => e.code === "CHANGE_FROM_QUANTITY_STALE")) return "stale";
    refuse(errors);
    return "ok";
  },
  async getOrder(id) {
    const d = await gql<{ order: OrderNode | null }>(q.ORDER, { id });
    return d.order ? normalize(d.order) : null;
  },
  async ordersUpdatedSince(since) {
    const ids: string[] = [];
    let after: string | null = null;
    do {
      const d: { orders: { nodes: { id: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } =
        await gql(q.ORDERS_SINCE, { query: `updated_at:>='${since}'`, after });
      ids.push(...d.orders.nodes.map((n) => n.id));
      after = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null;
    } while (after && ids.length < 1000);
    return ids;
  },
  async fulfill(orderId, lines, tracking, notify) {
    const { order } = await gql<{
      order: {
        fulfillments: { id: string; status: string; trackingInfo: { number: string }[] }[];
        fulfillmentOrders: {
          nodes: {
            id: string;
            status: string;
            lineItems: { nodes: { id: string; remainingQuantity: number; lineItem: { id: string } }[] };
          }[];
        };
      };
    }>(q.FULFILLMENT_ORDERS, { id: orderId });
    // A retry after a lost answer finds the parcel already there and does not create a second one.
    const same = order.fulfillments.find(
      (f) => f.status !== "CANCELLED" && f.trackingInfo.some((t) => t.number === tracking.number),
    );
    if (same) return same.id;
    const need = new Map(lines.map((l) => [l.externalLineId, l.quantity]));
    const parts = order.fulfillmentOrders.nodes
      .filter((f) => ["OPEN", "IN_PROGRESS"].includes(f.status))
      .map((f) => ({
        fulfillmentOrderId: f.id,
        fulfillmentOrderLineItems: f.lineItems.nodes.flatMap((l) => {
          const quantity = Math.min(need.get(l.lineItem.id) ?? 0, l.remainingQuantity);
          if (!quantity) return [];
          need.set(l.lineItem.id, need.get(l.lineItem.id)! - quantity);
          return [{ id: l.id, quantity }];
        }),
      }))
      .filter((f) => f.fulfillmentOrderLineItems.length);
    if ([...need.values()].some((n) => n > 0))
      throw new ProviderError(
        "Shopify has fewer open units on this order than this parcel holds. Check the order in Shopify.",
        false,
      );
    const d = await gql<{ fulfillmentCreate: { fulfillment: { id: string } | null; userErrors: UserError[] } }>(
      q.FULFILL,
      {
        fulfillment: {
          lineItemsByFulfillmentOrder: parts,
          notifyCustomer: notify,
          trackingInfo: {
            company: tracking.company,
            number: tracking.number,
            ...(tracking.url ? { url: tracking.url } : {}),
          },
        },
      },
    );
    refuse(d.fulfillmentCreate.userErrors);
    return d.fulfillmentCreate.fulfillment!.id;
  },
  async updateTracking(id, t) {
    const d = await gql<{ fulfillmentTrackingInfoUpdate: { userErrors: UserError[] } }>(q.TRACKING, {
      id,
      tracking: { company: t.company, number: t.number, ...(t.url ? { url: t.url } : {}) },
    });
    refuse(d.fulfillmentTrackingInfoUpdate.userErrors);
  },
  async markDelivered(id) {
    const d = await gql<{ fulfillmentEventCreate: { userErrors: UserError[] } }>(q.DELIVERED, {
      event: { fulfillmentId: id, status: "DELIVERED" },
    });
    refuse(d.fulfillmentEventCreate.userErrors);
  },
  async refund(orderId, amount, currency, note, key) {
    const { order } = await gql<{
      order: {
        transactions: {
          id: string;
          kind: string;
          status: string;
          gateway: string;
          maximumRefundableV2: { amount: string } | null;
        }[];
      };
    }>(q.REFUND_PARENTS, { id: orderId });
    let left = parseDecimal(amount);
    const transactions = order.transactions
      .filter((t) => ["SALE", "CAPTURE"].includes(t.kind) && t.status === "SUCCESS")
      .flatMap((t) => {
        const take = Math.min(left, t.maximumRefundableV2 ? parseDecimal(t.maximumRefundableV2.amount) : left);
        if (take <= 0) return [];
        left -= take;
        return [{ orderId, parentId: t.id, kind: "REFUND", gateway: t.gateway, amount: (take / 100).toFixed(2) }];
      });
    if (left > 0) throw new ProviderError("Shopify has no payment left on this order to refund that amount.", false);
    const d = await gql<{ refundCreate: { refund: { id: string } | null; userErrors: UserError[] } }>(q.REFUND, {
      key,
      input: { orderId, currency, note, notify: true, transactions },
    });
    refuse(d.refundCreate.userErrors);
    return d.refundCreate.refund!.id;
  },
  async cancel(id, note) {
    const d = await gql<{ orderCancel: { orderCancelUserErrors: UserError[] } }>(q.CANCEL, { id, note });
    refuse(d.orderCancel.orderCancelUserErrors);
  },
  async payouts() {
    type M = { amount: string };
    const d = await gql<{
      shopifyPaymentsAccount: {
        payouts: {
          nodes: {
            id: string;
            status: string;
            issuedAt: string;
            net: M & { currencyCode: string };
            summary: Record<string, M>;
          }[];
        };
      } | null;
    }>(q.PAYOUTS);
    return (d.shopifyPaymentsAccount?.payouts.nodes ?? []).map((p) => {
      const s = (k: string) => parseDecimal(p.summary[k]?.amount ?? "0");
      const net = parseDecimal(p.net.amount),
        fees = s("chargesFee") + s("refundsFee") + s("adjustmentsFee");
      return {
        externalId: p.id,
        status: p.status.toLowerCase(),
        currency: p.net.currencyCode,
        net,
        fees,
        gross: net + fees,
        issuedOn: p.issuedAt.slice(0, 10),
        summary: p.summary,
      };
    });
  },
  async registerWebhooks(url) {
    const topics = [
      "ORDERS_CREATE",
      "ORDERS_UPDATED",
      "ORDERS_PAID",
      "ORDERS_CANCELLED",
      "REFUNDS_CREATE",
      "RETURNS_REQUEST",
      "PRODUCTS_DELETE",
      "APP_UNINSTALLED",
    ];
    const { webhookSubscriptions } = await gql<{ webhookSubscriptions: { nodes: { topic: string; uri: string }[] } }>(
      q.WEBHOOKS,
    );
    const missing = topics.filter((t) => !webhookSubscriptions.nodes.some((w) => w.topic === t && w.uri === url));
    for (const topic of missing) {
      const d = await gql<{ webhookSubscriptionCreate: { userErrors: UserError[] } }>(q.WEBHOOK_CREATE, {
        topic,
        uri: url,
      });
      refuse(d.webhookSubscriptionCreate.userErrors);
    }
    return missing;
  },
};
