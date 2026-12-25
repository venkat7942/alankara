import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/config/env";
import type { Address, ChannelOrder, CheckoutProvider } from "../types";

/** One sample price. Real shipping prices, taxes and discount codes come from Shopify. */
export const PRACTICE_SHIPPING = { title: "Standard, 3 to 5 days", amount: 599 };
/** Plays the payment company in a practice database. It takes no card and no money. */
export const practiceCheckout: CheckoutProvider = {
  create: (cart) => Promise.resolve({ externalId: cart.checkoutId, url: `/checkout/practice/${cart.checkoutId}` }),
};
const sign = (raw: string) =>
  createHmac("sha256", `practice-checkout:${env().SUPABASE_SECRET_KEY}`).update(raw).digest("base64");
/** A message as a payment company would send it: signed, and with its own number so a repeat is recognised. */
export function message(event: string, order: ChannelOrder) {
  const raw = JSON.stringify({ event, order });
  return { raw, signature: sign(raw) };
}
export function verify(raw: string, signature: string): { event: string; order: ChannelOrder } | null {
  const expected = Buffer.from(sign(raw), "base64"),
    given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected) ? JSON.parse(raw) : null;
}
export function paidOrder(p: {
  checkoutId: string;
  currency: string;
  customer: { email: string; name: string; phone: string };
  address: Address;
  lines: { sku: string; title: string; quantity: number; unitPrice: number }[];
}): ChannelOrder {
  const now = new Date().toISOString(),
    subtotal = p.lines.reduce((n, l) => n + l.quantity * l.unitPrice, 0),
    total = subtotal + PRACTICE_SHIPPING.amount;
  return {
    externalId: p.checkoutId,
    name: "",
    placedAt: now,
    updatedAt: now,
    cancelledAt: null,
    financialStatus: "paid",
    currency: p.currency,
    subtotal,
    discount: 0,
    shipping: PRACTICE_SHIPPING.amount,
    tax: 0,
    total,
    paid: total,
    fees: 0,
    checkoutId: p.checkoutId,
    shippingMethod: PRACTICE_SHIPPING.title,
    payments: [
      {
        externalId: `${p.checkoutId}:paid`,
        kind: "sale",
        status: "success",
        amount: total,
        method: "Practice card",
        message: "",
        processedAt: now,
      },
    ],
    customer: p.customer,
    address: p.address,
    billing: p.address,
    lines: p.lines.map((l, i) => ({
      externalId: `${p.checkoutId}:${i + 1}`,
      variantExternalId: null,
      sku: l.sku,
      title: l.title,
      quantity: l.quantity,
      currentQuantity: l.quantity,
      unitPrice: l.unitPrice,
      discount: 0,
      tax: 0,
    })),
    refunds: [],
    returns: [],
  };
}
/** The same order after some or all of its money went back. */
export function refundedOrder(o: ChannelOrder, refund: { id: string; amount: number }, cancel: boolean): ChannelOrder {
  const now = new Date().toISOString(),
    // Cancelling an order that was already refunded in full gives nothing back.
    refunds = refund.amount
      ? [...o.refunds, { externalId: refund.id, amount: refund.amount, createdAt: now }]
      : o.refunds,
    back = refunds.reduce((n, r) => n + r.amount, 0);
  return {
    ...o,
    updatedAt: now,
    cancelledAt: cancel ? now : o.cancelledAt,
    financialStatus: back >= o.paid ? "refunded" : "partially_refunded",
    refunds,
    payments: refund.amount
      ? [
          ...o.payments,
          {
            externalId: refund.id,
            kind: "refund",
            status: "success",
            amount: refund.amount,
            method: "Practice card",
            message: "",
            processedAt: now,
          },
        ]
      : o.payments,
    lines: cancel ? o.lines.map((l) => ({ ...l, currentQuantity: 0 })) : o.lines,
  };
}
