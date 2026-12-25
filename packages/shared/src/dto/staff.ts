import { z } from "zod";
import { MOMENTS } from "@alankara/shared/utilities/buying";
import { ROLES } from "@alankara/shared/types/actor";
import { settingsSchema } from "./settings";
import { guide, nextStep } from "./guide";
import { list, shop } from "./responses";
import { rows, stamp } from "./rows";

const s = z.string(),
  n = z.number(),
  b = z.boolean(),
  sn = s.nullable(),
  nn = n.nullable();
const many = <T extends z.ZodType>(row: T) => z.array(row);
/** A document without its storage path. Photos carry a link that works for an hour. */
export const document = rows.documents.omit({ path: true }).extend({ url: sn });
const history = many(rows.status_history);
/** One line of a record's own history. */
const event = z.object({ id: n, action: s, actor_label: s, details: z.record(s, z.unknown()), created_at: stamp });

const supplier = rows.suppliers;
const proposal = rows.proposals.extend({ supplier_name: s, photo: sn });
const supplierPrice = rows.supplier_products.extend({ sku: s, name: s, supplier_name: s, title: s, usd: nn });
const purchaseOrder = rows.purchase_orders.extend({ supplier_name: s, units: n, accepted: n });
const bill = rows.supplier_bills.extend({ supplier_name: s, order_number: s });
const payment = rows.supplier_payments
  .omit({ idempotency_key: true })
  .extend({ supplier_name: s, order_number: sn, used: n });
const dispute = rows.supplier_disputes.extend({
  supplier_name: s,
  order_number: s,
  description: s,
  credit_number: sn,
  replacement_number: sn,
});
const part = rows.payment_terms.pick({ label: true, due_when: true, due_on: true, percent_bp: true }).extend({
  due_when: z.enum(MOMENTS),
  amount_minor: n,
  left_minor: n,
  since: sn,
  state: z.enum(["paid", "due", "later"]),
});
const movement = rows.inventory_movements.omit({ idempotency_key: true }).extend({ sku: s, bin: s, batch_number: s });
const bin = z.object({ id: s, warehouse_id: s, label: s });
const parcel = rows.fulfillments.extend({
  lines: many(z.object({ title: s, sku: s, quantity: n })).nullable(),
  shopify_id: sn,
});
const customerReturn = rows.customer_returns.extend({
  order_number: s,
  warehouse_id: s,
  lines: many(z.object({ id: s, title: s, quantity: n, restocked: n, damaged: n })).nullable(),
});
const refund = rows.refunds.extend({ order_number: s });
const productProfit = z.object({
  product_id: sn,
  title: s,
  units: n,
  sales: n,
  cogs: n,
  fees: n,
  label: n,
  refunds: n,
  contribution: n,
});
export const landedLine = rows.landed_cost_lines.extend({ sku: s, name: s });

export const me = z.object({
  userId: s,
  email: s,
  label: s,
  roles: many(z.enum(ROLES)),
  supplierId: sn,
});
export const staffAnswers = {
  "/options": z.object({
    suppliers: many(z.object({ id: s, name: s, status: s })),
    products: many(z.object({ id: s, name: s })),
    variants: many(z.object({ id: s, product_id: s, sku: s, label: s, weight_g: n })),
    currencies: many(z.object({ code: s, name: s })),
    warehouses: many(z.object({ id: s, code: s, name: s })),
    bins: many(bin),
    categories: many(s),
  }),
  "/settings": z.object({
    business: rows.businesses.omit({ singleton: true }).extend({ settings: settingsSchema }),
    rates: many(rows.exchange_rates),
    warehouses: many(rows.warehouses),
    people: many(z.object({ user_id: s, email: s, full_name: s, active: b, roles: many(z.enum(ROLES)) })),
    connected: z.object({ shopify: b, checkout: b, books: b, shipping: b, email: b, ai: b }),
  }),
  "/dashboard": z.object({
    figures: z.record(s, n),
    best: many(productProfit),
    slow: many(z.object({ product_id: s, name: s, on_hand: n, sold: n })),
  }),
  "/next-steps": many(nextStep),
  "/reports": z.object({
    profit: many(productProfit),
    aging: many(
      z.object({
        product_id: s,
        name: s,
        sku: s,
        batch_number: s,
        on_hand: n,
        days: n,
        value: n,
        last_sale: stamp.nullable(),
      }),
    ),
    suppliers: many(
      z.object({
        id: s,
        name: s,
        orders: n,
        ordered: n,
        accepted: n,
        bad: n,
        purchased_usd: n,
        late: n,
        shipped: n,
      }),
    ),
    aging_days: n,
  }),
  "/suppliers": list(supplier.extend({ orders: n })),
  "/suppliers/:id": supplier.extend({
    guide,
    orders: many(purchaseOrder),
    products: many(supplierPrice),
    balance: many(z.object({ currency: s, billed: n, credited: n, paid: n, advances: n })),
    notes: many(rows.supplier_notes),
    bills: many(bill),
    payments: many(payment),
    disputes: many(dispute),
    free_credits: many(z.object({ id: s, number: s, bill_number: s, currency: s, free: n })),
    /** True when the supplier has a login of its own. */
    portal: b,
    documents: many(document),
    history,
  }),
  "/proposals": list(proposal),
  "/proposals/:id": rows.proposals.extend({
    guide,
    supplier: supplier.nullable(),
    documents: many(document),
    messages: many(rows.proposal_messages),
    similar: many(
      z.object({
        id: s,
        name: s,
        supplier_name: s,
        status: s,
        currency: s,
        unit_cost_minor: n,
        usd: nn,
        moq: n,
        lead_time_days: n,
      }),
    ),
    history,
  }),
  "/sourcing-requests": list(rows.sourcing_requests.extend({ quotes: n, invited: n })),
  "/sourcing-requests/:id": rows.sourcing_requests.extend({
    guide,
    quotes: many(rows.quotations.extend({ supplier_name: s, usd: nn })),
  }),
  "/requisitions": many(rows.requisitions.extend({ sku: s, name: s })),
  "/supplier-prices": many(supplierPrice),
  "/purchase-orders": list(purchaseOrder),
  "/purchase-orders/:id": rows.purchase_orders.extend({
    guide,
    supplier: supplier.nullable(),
    lines: many(rows.po_lines),
    milestones: many(rows.po_milestones),
    bills: many(bill),
    payments: many(payment),
    shipments: many(z.object({ id: s, number: s, status: s, expected_at: sn })),
    schedule: many(part),
    disputes: many(dispute),
    documents: many(document),
    portal: b,
    history,
  }),
  "/shipments": list(rows.shipments.extend({ supplier_name: s, units: n, orders: sn })),
  "/shipments/:id": rows.shipments.extend({
    guide,
    supplier: supplier.nullable(),
    run: rows.landed_cost_runs.nullable(),
    run_lines: many(landedLine),
    compliance: rows.shipment_compliance.nullable(),
    lines: many(rows.shipment_lines.extend({ description: s, order_number: s, purchase_order_id: s, variant_id: s })),
    receipts: many(rows.receipt_lines.extend({ number: s, description: s, created_at: stamp })),
    costs: many(rows.shipment_costs),
    packages: many(rows.shipment_packages),
    disputes: many(dispute),
    terms: many(z.object({ number: s, incoterm: s })),
    bins: many(bin),
    documents: many(document),
    history,
  }),
  "/supplier-disputes": list(dispute),
  "/drafts": many(rows.drafts),
  "/drafts/:id": rows.drafts.extend({ documents: many(document) }),
  "/shippable-lines": many(
    z.object({
      id: s,
      number: s,
      purchase_order_id: s,
      supplier_id: s,
      description: s,
      left: n,
    }),
  ),
  "/supplier-bills": list(bill),
  "/supplier-bills/:id": rows.supplier_bills.extend({
    guide,
    supplier: supplier.nullable(),
    order: rows.purchase_orders.nullable(),
    lines: many(rows.supplier_bill_lines.extend({ description: s, ordered: n, accepted: n, po_unit: n })),
    issues: many(rows.match_exceptions),
    credits: many(rows.supplier_credits),
    payments: many(payment),
    documents: many(document),
    history,
  }),
  "/supplier-payments": list(payment),
  "/supplier-returns": many(
    rows.supplier_returns.extend({
      supplier_name: s,
      order_number: s,
      lines: many(z.object({ description: s, quantity: n })).nullable(),
    }),
  ),
  "/products": list(
    z.object({
      id: s,
      name: s,
      category: s,
      status: s,
      compliance_status: s,
      web_status: s,
      site_mode: s,
      edited: b,
      slug: sn,
      updated_at: stamp,
      skus: sn,
      on_hand: n,
      available: n,
      low: b.nullable(),
      price_minor: nn,
      unpriced: b.nullable(),
      published: b,
      photo: sn,
    }),
  ),
  "/products/:id": rows.products.extend({
    variants: many(rows.variants),
    stock: many(rows.variant_stock),
    documents: many(document),
    suppliers: many(supplierPrice),
    lots: many(
      z.object({
        id: s,
        sku: s,
        batch_number: s,
        received_at: stamp,
        unit_cost_minor: s,
        cost_status: s,
        supplier: sn,
        on_hand: n,
        bins: sn,
      }),
    ),
    movements: many(movement),
    prices: many(rows.price_history),
    shopify: rows.integration_mappings.nullable(),
    purchase_orders: many(z.object({ id: s, number: s, supplier_name: s, status: s, quantity: n, created_at: stamp })),
    orders: many(z.object({ id: s, number: s, status: s, quantity: n, placed_at: stamp })),
    history: many(event),
  }),
  "/pricing": z.object({
    rows: many(
      z.object({
        variant_id: s,
        product_id: s,
        sku: s,
        name: s,
        title: s,
        price_minor: nn,
        cost: sn,
        final: b.nullable(),
        on_hand: n,
        contribution_minor: nn,
        contribution_margin_bp: nn,
      }),
    ),
    settings: settingsSchema,
  }),
  "/inventory/stock": list(
    z.object({
      variant_id: s,
      product_id: s,
      sku: s,
      barcode: sn,
      name: s,
      title: s,
      warehouse: s,
      on_hand: n,
      reserved: n,
      available: n,
      reorder_level: n,
      reorder_quantity: n,
      incoming: n,
      bins: sn,
    }),
  ),
  "/inventory/movements": list(movement),
  "/orders": list(rows.orders.extend({ customer: s, units: n, tracking: s })),
  "/orders/:id": rows.orders.extend({
    guide,
    customer: rows.customers.nullable(),
    lines: many(rows.order_lines.extend({ product_id: sn, held: nn, wanted: nn })),
    parcels: many(parcel),
    returns: many(customerReturn),
    refunds: many(refund),
    bins: many(bin),
    payments: many(rows.order_payments),
    profit: z.object({ sales: n, cogs: n, fees: n, label: n, contribution: n }).nullable(),
    history,
  }),
  "/customers": list(rows.customers.extend({ orders: n, spent: n })),
  "/returns": many(customerReturn),
  "/refunds": many(refund),
  "/integrations/shopify": z.object({
    connected: b,
    domain: sn,
    shop: z.union([shop, z.object({ error: s })]).nullable(),
    products: many(
      z.object({
        id: s,
        name: s,
        status: s,
        compliance_status: s,
        unpriced: b,
        available: n,
        external_id: sn,
        synced_at: stamp.nullable(),
        job_status: sn,
        job_error: sn,
      }),
    ),
    warehouses: many(rows.warehouses),
    links: many(rows.integration_mappings),
    queue: list(rows.outbox),
    inbox: many(rows.webhook_inbox),
    runs: many(rows.sync_runs),
  }),
  "/integrations/books": z.object({
    connected: b,
    events: list(rows.financial_events),
    counts: z.record(s, n),
    payouts: many(rows.payouts),
  }),
  "/audit-events": list(rows.audit_events),
  "/api-clients": z.object({
    clients: many(rows.api_clients.omit({ user_id: true }).extend({ roles: many(z.enum(ROLES)) })),
    scopes: many(s),
  }),
};
