import { z } from "zod";
import { list } from "./responses";
import { rows } from "./rows";

/** What suppliers get. Every field is named here by hand, so a new column never reaches them by itself. */
const s = z.string(),
  n = z.number();
const document = rows.documents
  .pick({ id: true, kind: true, filename: true, mime: true, size_bytes: true, uploaded_by: true, created_at: true })
  .extend({ url: s.nullable() });
const profile = rows.suppliers.omit({ created_at: true, updated_at: true, details: true });
const product = rows.proposals.omit({ supplier_id: true });
const request = rows.sourcing_requests.pick({
  id: true,
  number: true,
  status: true,
  title: true,
  description: true,
  quantity: true,
  needed_by: true,
  created_at: true,
});
const order = rows.purchase_orders.pick({
  id: true,
  number: true,
  status: true,
  currency: true,
  total_minor: true,
  advance_bp: true,
  expected_ship_date: true,
  payment_terms: true,
  notes: true,
  response_note: true,
  created_at: true,
});
const orderRow = order.extend({ units: n, accepted: n });
const shipment = rows.shipments.pick({
  id: true,
  number: true,
  status: true,
  origin: true,
  origin_country: true,
  carrier: true,
  tracking_number: true,
  airway_bill: true,
  cartons: true,
  weight_g: true,
  customs_classification: true,
  expected_at: true,
  dispatched_at: true,
  delivered_at: true,
  exception_note: true,
  created_at: true,
});
const bill = rows.supplier_bills.pick({
  id: true,
  number: true,
  status: true,
  purchase_order_id: true,
  supplier_invoice_number: true,
  invoice_date: true,
  due_date: true,
  currency: true,
  other_charges_minor: true,
  total_minor: true,
  credited_minor: true,
  paid_minor: true,
  created_at: true,
});
const billRow = bill.extend({ order_number: s });
const payment = rows.supplier_payments
  .pick({
    id: true,
    number: true,
    kind: true,
    purchase_order_id: true,
    currency: true,
    amount_minor: true,
    method: true,
    reference: true,
    paid_on: true,
  })
  .extend({ order_number: s.nullable() });
export const supplierAnswers = {
  "/supplier/home": z.object({
    name: s,
    status: s,
    orders: z.array(orderRow),
    open_requests: n,
    discussions: n,
    balance: z.array(z.object({ currency: s, billed: n, credited: n, paid: n, advances: n })),
  }),
  "/supplier/profile": profile.extend({ documents: z.array(document) }),
  "/supplier/products": list(product.extend({ photo: s.nullable() })),
  "/supplier/products/:id": product.extend({
    documents: z.array(document),
    messages: z.array(rows.proposal_messages.omit({ created_by: true })),
  }),
  "/supplier/requests": list(request.extend({ quotes: n })),
  "/supplier/requests/:id": request.extend({
    quote: rows.quotations.omit({ supplier_id: true }).nullable(),
  }),
  "/supplier/purchase-orders": list(orderRow),
  "/supplier/purchase-orders/:id": order.extend({
    lines: z.array(rows.po_lines.omit({ variant_id: true, received: true })),
    milestones: z.array(rows.po_milestones.omit({ created_by: true })),
    bills: z.array(billRow),
    payments: z.array(payment),
    shippable: z.array(z.object({ id: s, number: s, purchase_order_id: s, supplier_id: s, description: s, left: n })),
  }),
  "/supplier/shipments": list(shipment.extend({ units: n, orders: s.nullable() })),
  "/supplier/shipments/:id": shipment.extend({
    lines: z.array(rows.shipment_lines.extend({ description: s, order_number: s, purchase_order_id: s })),
    documents: z.array(document),
    costs: z.array(
      rows.shipment_costs.pick({
        id: true,
        type: true,
        description: true,
        currency: true,
        amount_minor: true,
        created_at: true,
      }),
    ),
  }),
  "/supplier/bills": list(billRow),
  "/supplier/bills/:id": bill.extend({
    lines: z.array(rows.supplier_bill_lines.extend({ description: s, accepted: n })),
    issues: z.array(
      rows.match_exceptions.pick({
        id: true,
        type: true,
        expected: true,
        actual: true,
        difference_minor: true,
        status: true,
        resolution_note: true,
      }),
    ),
    credits: z.array(rows.supplier_credits.pick({ id: true, number: true, amount_minor: true, reason: true })),
    documents: z.array(document),
  }),
  "/supplier/payments": list(payment),
};
