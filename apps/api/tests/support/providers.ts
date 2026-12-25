/**
 * Plays the outside systems for tests: Shopify, Druthion Books, Resend, Shippo, Supabase Auth and Storage.
 * Every Shopify request is checked against the real published schema, variables included.
 */
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { gunzipSync } from "node:zlib";
import { Ai } from "./ai";
import { ROOT } from "./database";
import { buildClientSchema, getVariableValues, parse, validate, type OperationDefinitionNode } from "graphql";

const raw = JSON.parse(
  gunzipSync(readFileSync(new URL("node_modules/@shopify/dev-mcp/dist/data/admin_2026-10.json.gz", ROOT))).toString(),
);
const schema = buildClientSchema(raw.data ?? raw, { assumeValid: true });
const front = JSON.parse(
  gunzipSync(
    readFileSync(new URL("node_modules/@shopify/dev-mcp/dist/data/storefront-graphql_2026-10.json.gz", ROOT)),
  ).toString(),
);
const storefront = buildClientSchema(front.data ?? front, { assumeValid: true });
const channel = (name: string, app: string) => ({ name, handle: app, app: { title: app, handle: app } });
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const money = (n: number) => ({ shopMoney: { amount: (n / 100).toFixed(2), currencyCode: "USD" } });
export const SHOP = "alankara-test.myshopify.com",
  SECRET = "shpss_test_secret",
  LOCATION = "gid://shopify/Location/1";
const JWT_SECRET = "test-secret-test-secret-test-secret-1234";
const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
const jwt = (claims: object) => {
  const h = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ exp: 2_000_000_000, ...claims })}`;
  return `${h}.${createHmac("sha256", JWT_SECRET).update(h).digest("base64url")}`;
};

export class Providers {
  ai = new Ai();
  available = new Map<string, number>();
  products = new Map<string, Any>();
  orders = new Map<string, Any>();
  collections = new Map<string, string>();
  webhooks: Any[] = [];
  books = new Map<string, { reference: string; event: Any }>();
  emails: Any[] = [];
  shopifyCalls: string[] = [];
  writes: Any[] = [];
  labels = 0;
  down = { books: false, shopify: false, booksNoReference: false, booksLosesAnswer: false };
  users = new Map<string, { id: string; email: string; password: string }>();
  tokens = new Map<string, string>();
  files = new Map<string, { body: Buffer; type: string }>();
  createUserHook: (id: string, email: string) => Promise<void> = async () => {};
  private n = 100;
  server!: http.Server;
  url = "";
  id = (type: string) => `gid://shopify/${type}/${++this.n}`;

  /** A customer pays in the Shopify store: Shopify itself takes the units out of its free quantity. */
  placeOrder(o: {
    variantId: string;
    sku: string;
    quantity: number;
    unit: number;
    shipping?: number;
    tax?: number;
    fee?: number;
    status?: string;
    email?: string;
    checkout?: string;
  }) {
    const id = this.id("Order"),
      sub = o.quantity * o.unit,
      total = sub + (o.shipping ?? 0) + (o.tax ?? 0),
      paid = (o.status ?? "PAID") === "PAID",
      now = new Date().toISOString();
    const item = [...this.products.values()].flatMap((p) => p.variants).find((v: Any) => v.id === o.variantId)
      ?.inventoryItem.id;
    if (item) this.available.set(item, (this.available.get(item) ?? 0) - o.quantity);
    const line = this.id("LineItem");
    const order: Any = {
      id,
      name: `#${this.n}`,
      createdAt: now,
      updatedAt: now,
      cancelledAt: null,
      displayFinancialStatus: o.status ?? "PAID",
      currencyCode: "USD",
      email: o.email ?? "asha@example.com",
      customAttributes: o.checkout ? [{ key: "alankara_checkout", value: o.checkout }] : [],
      shippingLine: { title: "Standard" },
      billingAddress: null,
      phone: null,
      subtotalPriceSet: money(sub),
      totalDiscountsSet: money(0),
      totalShippingPriceSet: money(o.shipping ?? 0),
      totalTaxSet: money(o.tax ?? 0),
      totalPriceSet: money(total),
      totalReceivedSet: money(paid ? total : 0),
      customer: { displayName: "Asha Rao", defaultPhoneNumber: null },
      shippingAddress: {
        name: "Asha Rao",
        address1: "12 Palm Ln",
        address2: "",
        city: "Phoenix",
        provinceCode: "AZ",
        zip: "85001",
        countryCodeV2: "US",
        phone: "+16025550100",
      },
      lineItems: {
        nodes: [
          {
            id: line,
            sku: o.sku,
            title: "Kondapalli toy",
            variantTitle: null,
            quantity: o.quantity,
            currentQuantity: o.quantity,
            originalUnitPriceSet: money(o.unit),
            priceAfterAllDiscountsBeforeTaxesSet: money(sub),
            taxLines: [{ priceSet: money(o.tax ?? 0) }],
            variant: { id: o.variantId },
          },
        ],
        pageInfo: { hasNextPage: false },
      },
      transactions: paid
        ? [
            {
              id: this.id("OrderTransaction"),
              kind: "SALE",
              status: "SUCCESS",
              gateway: "shopify_payments",
              processedAt: new Date().toISOString(),
              errorCode: null,
              amountSet: money(total),
              paymentDetails: { company: "Visa" },
              maximumRefundableV2: { amount: (total / 100).toFixed(2) },
              fees: [{ amount: { amount: ((o.fee ?? 0) / 100).toFixed(2) } }],
            },
          ]
        : [],
      refunds: [],
      returns: { nodes: [] },
      fulfillments: [],
      fulfillmentOrders: {
        nodes: [
          {
            id: this.id("FulfillmentOrder"),
            status: "OPEN",
            lineItems: {
              nodes: [
                { id: this.id("FulfillmentOrderLineItem"), remainingQuantity: o.quantity, lineItem: { id: line } },
              ],
            },
          },
        ],
      },
      item,
      total,
    };
    this.orders.set(id, order);
    return order;
  }
  touch(o: Any) {
    o.updatedAt = new Date(Math.max(Date.now(), Date.parse(o.updatedAt) + 1000)).toISOString();
  }
  pay(o: Any, fee = 0) {
    o.displayFinancialStatus = "PAID";
    o.totalReceivedSet = o.totalPriceSet;
    o.transactions = [
      {
        id: this.id("OrderTransaction"),
        kind: "SALE",
        status: "SUCCESS",
        gateway: "shopify_payments",
        processedAt: new Date().toISOString(),
        errorCode: null,
        amountSet: money(o.total),
        paymentDetails: { company: "Visa" },
        maximumRefundableV2: { amount: (o.total / 100).toFixed(2) },
        fees: [{ amount: { amount: (fee / 100).toFixed(2) } }],
      },
    ];
    this.touch(o);
  }
  addRefund(o: Any, amount: number) {
    const r = { id: this.id("Refund"), createdAt: new Date().toISOString(), totalRefundedSet: money(amount) };
    o.refunds.push(r);
    const all = o.refunds.reduce((n: number, x: Any) => n + Number(x.totalRefundedSet.shopMoney.amount) * 100, 0);
    o.displayFinancialStatus = all >= o.total ? "REFUNDED" : "PARTIALLY_REFUNDED";
    this.touch(o);
    return r;
  }
  cancelOrder(o: Any) {
    o.cancelledAt = new Date().toISOString();
    o.lineItems.nodes.forEach((l: Any) => {
      if (o.item) this.available.set(o.item, this.available.get(o.item)! + l.currentQuantity);
      l.currentQuantity = 0;
    });
    this.addRefund(o, o.total);
  }
  webhook(topic: string, payload: object, secret = SECRET, id: string = randomUUID()) {
    const body = JSON.stringify(payload);
    return {
      body,
      headers: {
        "content-type": "application/json",
        "x-shopify-topic": topic,
        "x-shopify-webhook-id": id,
        "x-shopify-shop-domain": SHOP,
        "x-shopify-hmac-sha256": createHmac("sha256", secret).update(body).digest("base64"),
      },
    };
  }

  private graphql({ query, variables }: { query: string; variables: Any }): Any {
    const doc = parse(query),
      bad = validate(schema, doc);
    const op = doc.definitions[0] as OperationDefinitionNode,
      name = op.name!.value;
    const vars = getVariableValues(schema, op.variableDefinitions ?? [], variables ?? {});
    if (bad.length || ("errors" in vars && vars.errors))
      return {
        errors: [...bad, ...(("errors" in vars && vars.errors) || [])].map((e) => ({
          message: `SCHEMA ${name}: ${e.message}`,
        })),
      };
    this.shopifyCalls.push(name);
    if (op.operation === "mutation") this.writes.push({ name, variables });
    const v = variables,
      ok = { userErrors: [] };
    const data = ((): Any => {
      switch (name) {
        case "Check":
          return {
            shop: { name: "Alankara test store" },
            locations: { nodes: [{ id: LOCATION, name: "Phoenix", isActive: true }] },
          };
        case "Collection": {
          const id = this.collections.get(v.handle);
          return { collectionByIdentifier: id ? { id } : null };
        }
        case "CollectionCreate": {
          const id = this.id("Collection");
          this.collections.set(v.collection.handle, id);
          return { collectionCreate: { collection: { id }, ...ok } };
        }
        case "Publications":
          return {
            publications: {
              nodes: [
                { id: "gid://shopify/Publication/1", channels: { nodes: [channel("Online Store", "online_store")] } },
                { id: "gid://shopify/Publication/2", channels: { nodes: [channel("Alankara website", "headless")] } },
              ],
            },
          };
        case "Publish":
          return { publishablePublish: ok };
        case "ProductSet": {
          const id = v.identifier?.id ?? this.id("Product"),
            old = this.products.get(id);
          const variants = v.input.variants.map((x: Any) => {
            const known = old?.variants.find((y: Any) => y.id === x.id);
            const made = known ?? { id: this.id("ProductVariant"), inventoryItem: { id: this.id("InventoryItem") } };
            if (!known) this.available.set(made.inventoryItem.id, x.inventoryQuantities[0].quantity);
            return { ...made, sku: x.sku, price: x.price };
          });
          this.products.set(id, { id, ...v.input, variants });
          return { productSet: { product: { id, variants: { nodes: variants } }, ...ok } };
        }
        case "Available":
          return {
            inventoryItem: this.available.has(v.id)
              ? { inventoryLevel: { quantities: [{ quantity: this.available.get(v.id) }] } }
              : null,
          };
        case "SetAvailable": {
          const q = v.input.quantities[0];
          if (this.available.get(q.inventoryItemId) !== q.changeFromQuantity)
            return {
              inventorySetQuantities: { userErrors: [{ message: "stale", code: "CHANGE_FROM_QUANTITY_STALE" }] },
            };
          this.available.set(q.inventoryItemId, q.quantity);
          return { inventorySetQuantities: ok };
        }
        case "Order":
          return { order: this.orders.get(v.id) ?? null };
        case "OrdersSince":
          return {
            orders: {
              nodes: [...this.orders.keys()].map((id) => ({ id })),
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          };
        case "FulfillmentOrders":
        case "RefundParents":
          return { order: this.orders.get(v.id) };
        case "Fulfill": {
          const fo = v.fulfillment.lineItemsByFulfillmentOrder[0];
          const o = [...this.orders.values()].find((x) => x.fulfillmentOrders.nodes[0].id === fo.fulfillmentOrderId)!;
          for (const l of fo.fulfillmentOrderLineItems)
            o.fulfillmentOrders.nodes[0].lineItems.nodes.find((x: Any) => x.id === l.id).remainingQuantity -=
              l.quantity;
          const f = {
            id: this.id("Fulfillment"),
            status: "SUCCESS",
            trackingInfo: [{ number: v.fulfillment.trackingInfo.number }],
          };
          o.fulfillments.push(f);
          this.touch(o);
          return { fulfillmentCreate: { fulfillment: { id: f.id }, ...ok } };
        }
        case "Tracking":
          return { fulfillmentTrackingInfoUpdate: ok };
        case "Delivered":
          return { fulfillmentEventCreate: ok };
        case "Refund": {
          const o = this.orders.get(v.input.orderId)!;
          const r = this.addRefund(
            o,
            Math.round(v.input.transactions.reduce((n: number, t: Any) => n + Number(t.amount), 0) * 100),
          );
          return { refundCreate: { refund: { id: r.id }, ...ok } };
        }
        case "Cancel":
          this.cancelOrder(this.orders.get(v.id)!);
          return { orderCancel: { orderCancelUserErrors: [] } };
        case "Payouts": {
          const m = (n: string) => ({ amount: n });
          return {
            shopifyPaymentsAccount: {
              payouts: {
                nodes: [
                  {
                    id: "gid://shopify/ShopifyPaymentsPayout/9",
                    status: "PAID",
                    issuedAt: "2026-12-20T00:00:00Z",
                    net: { amount: "38.52", currencyCode: "USD" },
                    summary: {
                      chargesGross: m("39.98"),
                      chargesFee: m("1.46"),
                      refundsFeeGross: m("0"),
                      refundsFee: m("0"),
                      adjustmentsGross: m("0"),
                      adjustmentsFee: m("0"),
                    },
                  },
                ],
              },
            },
          };
        }
        case "Webhooks":
          return { webhookSubscriptions: { nodes: this.webhooks } };
        case "WebhookCreate":
          this.webhooks.push({ id: this.id("WebhookSubscription"), topic: v.topic, uri: v.uri });
          return { webhookSubscriptionCreate: ok };
        default:
          throw new Error(`No test answer for ${name}`);
      }
    })();
    return { data };
  }
  /** Prices the visitor's cart in Shopify answers with, by variant. They follow what was published. */
  carts: Any[] = [];
  private cart({ query, variables }: { query: string; variables: Any }): Any {
    const doc = parse(query),
      op = doc.definitions[0] as OperationDefinitionNode,
      vars = getVariableValues(storefront, op.variableDefinitions ?? [], variables);
    const bad = [...validate(storefront, doc), ...(("errors" in vars && vars.errors) || [])];
    if (bad.length) return { errors: bad.map((e) => ({ message: `SCHEMA cart: ${e.message}` })) };
    this.carts.push(variables.input);
    const all = [...this.products.values()].flatMap((p) => p.variants);
    const nodes = variables.input.lines.map((l: Any) => {
      const v = all.find((x: Any) => x.id === l.merchandiseId);
      return {
        quantity: Math.min(l.quantity, this.available.get(v.inventoryItem.id) ?? 0),
        merchandise: { id: v.id },
        cost: { amountPerQuantity: { amount: v.price, currencyCode: "USD" } },
      };
    });
    const id = this.id("Cart");
    return {
      data: {
        cartCreate: {
          cart: { id, checkoutUrl: `https://${SHOP}/cart/c/${this.carts.length}`, lines: { nodes } },
          userErrors: [],
          warnings: [],
        },
      },
    };
  }
  private session(u: { id: string; email: string }) {
    const user = {
      id: u.id,
      email: u.email,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    };
    return {
      access_token: jwt({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", session_id: u.id }),
      refresh_token: `r-${u.id}`,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    };
  }
  async start(port = 0) {
    this.server = http.createServer(async (q, s) => {
      const chunks: Buffer[] = [];
      for await (const c of q) chunks.push(c as Buffer);
      const body = Buffer.concat(chunks),
        path = new URL(q.url!, "http://x").pathname;
      const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers":
          "*, authorization, apikey, x-client-info, content-type, x-upsert, cache-control, x-supabase-api-version",
        "access-control-allow-methods": "*, PUT, POST, GET",
      };
      const send = (o: unknown, status = 200) => {
        s.writeHead(status, { "content-type": "application/json", ...cors });
        s.end(JSON.stringify(o));
      };
      const json = (): Any => {
        try {
          return JSON.parse(body.toString());
        } catch {
          return {};
        }
      };
      const bearer = (q.headers.authorization ?? "").replace("Bearer ", "");
      const me = () => {
        try {
          const c = JSON.parse(Buffer.from(bearer.split(".")[1]!, "base64url").toString());
          return [...this.users.values()].find((u) => u.id === c.sub);
        } catch {
          return undefined;
        }
      };
      try {
        if (q.method === "OPTIONS") {
          s.writeHead(204, cors);
          return s.end();
        }
        if (path === "/ai/v1/messages") return await this.ai.answer(q, body, s);
        if (path === "/shopify/admin/oauth/access_token")
          return new URLSearchParams(body.toString()).get("client_secret") === SECRET
            ? send({ access_token: "shpat_test", scope: "", expires_in: 86399 })
            : send({ error: "invalid_client" }, 400);
        if (path.startsWith("/shopify/admin/api/2026-10/graphql.json"))
          return this.down.shopify
            ? send({ error: "down" }, 503)
            : q.headers["x-shopify-access-token"] !== "shpat_test"
              ? send({ error: "auth" }, 401)
              : send(this.graphql(json() as never));
        if (path === "/shopify/api/2026-10/graphql.json") {
          if (q.headers["shopify-storefront-private-token"] !== "storefront-test") return send({ error: "auth" }, 401);
          return send(this.cart(json() as never));
        }
        if (path === "/books") {
          if (this.down.books) return send({ error: "down" }, 503);
          const e = json(),
            sig = /^t=(\d+),v1=(\w+)$/.exec(String(q.headers["x-alankara-signature"]));
          if (!sig || createHmac("sha256", "books-secret").update(`${sig[1]}.${body}`).digest("hex") !== sig[2])
            return send({ error: "bad signature" }, 401);
          const known = this.books.get(e.event_id) ?? { reference: `JE-${this.books.size + 1}`, event: e };
          this.books.set(e.event_id, known);
          return this.down.booksLosesAnswer
            ? s.destroy()
            : send(this.down.booksNoReference ? {} : { reference: known.reference });
        }
        if (path.startsWith("/books/")) {
          const known = this.books.get(path.slice(7));
          return known ? send({ reference: known.reference }) : send({ error: "unknown" }, 404);
        }
        if (path === "/resend/emails") {
          this.emails.push(json());
          return send({ id: randomUUID() });
        }
        if (path === "/shippo/shipments/")
          return send({
            rates: [
              {
                object_id: "rate_1",
                provider: "USPS",
                servicelevel: { name: "Ground Advantage" },
                amount: "5.00",
                currency: "USD",
                estimated_days: 3,
              },
            ],
          });
        if (path === "/shippo/transactions/") {
          this.labels++;
          return send({
            object_id: "txn_1",
            status: "SUCCESS",
            tracking_number: "9400100000000000000001",
            tracking_url_provider: "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000001",
            label_url: "https://example.com/label.pdf",
          });
        }
        if (path === "/auth/v1/admin/users" && q.method === "POST") {
          const u = json();
          if (this.users.has(u.email)) return send({ code: 422, error_code: "email_exists", msg: "exists" }, 422);
          const user = { id: randomUUID(), email: u.email, password: u.password ?? "" };
          await this.createUserHook(user.id, user.email);
          this.users.set(user.email, user);
          return send(this.session(user).user);
        }
        if (path === "/auth/v1/admin/generate_link") {
          const u = this.users.get(json().email);
          if (!u) return send({ code: 404, error_code: "user_not_found", msg: "no" }, 404);
          const t = randomUUID();
          this.tokens.set(t, u.email);
          return send({
            ...this.session(u).user,
            action_link: "x",
            email_otp: "1",
            hashed_token: t,
            redirect_to: "",
            verification_type: "recovery",
          });
        }
        if (path === "/auth/v1/verify") {
          const e = this.tokens.get(json().token_hash);
          if (!e) return send({ code: 403, error_code: "otp_expired", msg: "expired" }, 403);
          this.tokens.delete(json().token_hash);
          return send(this.session(this.users.get(e)!));
        }
        if (path === "/auth/v1/token") {
          const b = json();
          const u = b.refresh_token
            ? [...this.users.values()].find((x) => `r-${x.id}` === b.refresh_token)
            : this.users.get(b.email);
          return u && (b.refresh_token || (u.password && u.password === b.password))
            ? send(this.session(u))
            : send({ code: 400, error_code: "invalid_credentials", msg: "wrong" }, 400);
        }
        if (path === "/auth/v1/user") {
          const u = me();
          if (!u) return send({ code: 401, error_code: "bad_jwt", msg: "no" }, 401);
          if (q.method === "PUT") u.password = json().password;
          return send(this.session(u).user);
        }
        if (path === "/auth/v1/logout") {
          s.writeHead(204, cors);
          return s.end();
        }
        if (path === "/auth/v1/.well-known/jwks.json") return send({ keys: [] });
        const key = (prefix: string) => decodeURIComponent(path.slice(prefix.length));
        if (path.startsWith("/storage/v1/object/upload/sign/documents/")) {
          const k = key("/storage/v1/object/upload/sign/documents/");
          if (q.method === "POST") return send({ url: `/object/upload/sign/documents/${k}?token=t` });
          let file = body,
            type = String(q.headers["content-type"] ?? "");
          if (type.includes("multipart")) {
            const head = body.indexOf("\r\n\r\n", body.indexOf("filename="));
            const end = body.lastIndexOf("\r\n--");
            type = /filename=[\s\S]*?content-type: ([^\r]+)/i.exec(body.subarray(0, head).toString())?.[1] ?? "";
            file = body.subarray(head + 4, end);
          }
          this.files.set(k, { body: file, type });
          return send({ Key: `documents/${k}` });
        }
        if (path.startsWith("/storage/v1/object/info/")) {
          const f = this.files.get(path.replace(/^\/storage\/v1\/object\/info\/(authenticated\/)?documents\//, ""));
          return f
            ? send({ id: "1", size: f.body.length, content_type: f.type, name: "x" })
            : send({ statusCode: "404", error: "not_found", message: "no" }, 404);
        }
        if (path === "/storage/v1/object/sign/documents")
          return send(
            json().paths.map((p: string) => ({
              path: p,
              error: null,
              signedURL: this.files.has(p) ? `/object/file/${p}` : null,
            })),
          );
        if (path.startsWith("/storage/v1/object/file/")) {
          const f = this.files.get(key("/storage/v1/object/file/"));
          if (!f) return send({}, 404);
          s.writeHead(200, { "content-type": f.type, ...cors });
          return s.end(f.body);
        }
        const bucket = /^\/storage\/v1\/object\/(documents|media)$/.exec(path)?.[1];
        if (bucket && q.method === "DELETE") {
          json().prefixes.forEach((p: string) => this.files.delete(bucket === "media" ? `media/${p}` : p));
          return send([]);
        }
        // Public photo copies are kept beside the private files, under their own folder.
        if (path.startsWith("/storage/v1/object/media/") && ["POST", "PUT"].includes(q.method!)) {
          this.files.set(key("/storage/v1/object/"), { body, type: String(q.headers["content-type"] ?? "") });
          return send({ Id: "1", Key: key("/storage/v1/object/") });
        }
        const direct = /^\/storage\/v1\/object\/documents\/(.+)$/.exec(path);
        if (direct && q.method === "POST") {
          this.files.set(decodeURIComponent(direct[1]!), { body, type: String(q.headers["content-type"] ?? "") });
          return send({ Id: "1", Key: `documents/${direct[1]}` });
        }
        const read = /^\/storage\/v1\/object\/(?:public\/(media\/.+)|(?:authenticated\/)?documents\/(.+))$/.exec(path);
        if (read && q.method === "GET") {
          const f = this.files.get(decodeURIComponent(read[1] ?? read[2]!));
          if (!f) return send({ statusCode: "404", error: "not_found", message: "no" }, 404);
          s.writeHead(200, { "content-type": f.type, ...cors });
          return s.end(f.body);
        }
        send({ error: `no test answer for ${q.method} ${path}` }, 404);
      } catch (e) {
        send({ error: String(e) }, 500);
      }
    });
    await new Promise<void>((done) => this.server.listen(port, "127.0.0.1", done));
    this.url = `http://127.0.0.1:${(this.server.address() as { port: number }).port}`;
    return this;
  }
  stop() {
    this.server.closeAllConnections();
    this.server.close();
  }
}
