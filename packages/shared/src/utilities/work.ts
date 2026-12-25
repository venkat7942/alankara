import type { Role } from "../types/actor";
/**
 * The work that can wait for you, most urgent first. Each kind has one condition in the database
 * (`NEEDS` in the views), used both to count it and to filter its list, so the two always agree.
 */
export type Work = {
  list: "orders" | "shipments" | "bills" | "purchase_orders" | "suppliers" | "proposals" | "products";
  needs: string;
  one: string;
  many: string;
  action: string;
  roles: Role[];
};
const w = (list: Work["list"], needs: string, one: string, many: string, action: string, ...roles: Role[]): Work => ({
  list,
  needs,
  one,
  many,
  action,
  roles,
});
export const WORK: Work[] = [
  w("orders", "cancel", "customer asks to cancel", "customers ask to cancel", "Decide", "sales"),
  w("orders", "problem", "order has a problem", "orders have a problem", "Look into it", "sales", "fulfillment"),
  w("orders", "pick", "paid order waits to be picked", "paid orders wait to be picked", "Start picking", "fulfillment"),
  w("orders", "pack", "order is being picked or packed", "orders are being picked or packed", "Pack", "fulfillment"),
  w("orders", "ship", "packed order waits to be shipped", "packed orders wait to be shipped", "Ship", "fulfillment"),
  w("orders", "return", "order has a return to handle", "orders have a return to handle", "Handle", "sales"),
  w(
    "shipments",
    "receive",
    "shipment arrived and is not counted",
    "shipments arrived and are not counted",
    "Receive goods",
    "warehouse",
  ),
  w(
    "bills",
    "settle",
    "bill differs from the order",
    "bills differ from the order",
    "Settle",
    "finance",
    "procurement",
  ),
  w(
    "bills",
    "approve",
    "bill matches and waits for approval",
    "bills match and wait for approval",
    "Approve",
    "finance",
  ),
  w(
    "bills",
    "pay",
    "bill is to be paid within 7 days",
    "bills are to be paid within 7 days",
    "Pay and record",
    "finance",
  ),
  w("purchase_orders", "due", "order has a payment due", "orders have a payment due", "Pay and record", "finance"),
  w(
    "purchase_orders",
    "approve",
    "purchase order waits for approval",
    "purchase orders wait for approval",
    "Approve",
    "procurement",
  ),
  w(
    "purchase_orders",
    "send",
    "approved order is not sent yet",
    "approved orders are not sent yet",
    "Send",
    "procurement",
  ),
  w(
    "purchase_orders",
    "ship",
    "order is ready and has no shipment",
    "orders are ready and have no shipment",
    "Add shipment",
    "procurement",
  ),
  w("purchase_orders", "dispute", "order has an open dispute", "orders have an open dispute", "Settle", "procurement"),
  w("shipments", "cost", "shipment has no final cost", "shipments have no final cost", "Work out the cost", "finance"),
  w("suppliers", "review", "supplier waits for your review", "suppliers wait for your review", "Review", "procurement"),
  w(
    "proposals",
    "review",
    "supplier's product waits for an answer",
    "suppliers' products wait for an answer",
    "Answer",
    "procurement",
  ),
  w("products", "price", "product has no price", "products have no price", "Set prices", "sales"),
  w("products", "photo", "product has no photo", "products have no photo", "Add photos", "sales"),
  w(
    "products",
    "publish",
    "product is not on the website yet",
    "products are not on the website yet",
    "Finish and publish",
    "sales",
  ),
  w(
    "products",
    "changed",
    "product has changes customers do not see",
    "products have changes customers do not see",
    "Publish changes",
    "sales",
  ),
  w("products", "low", "product is running low", "products are running low", "Order more", "procurement", "sales"),
];
/** The page of each list. */
export const LISTS: Record<Work["list"], string> = {
  orders: "/admin/orders",
  shipments: "/admin/shipments",
  bills: "/admin/bills",
  purchase_orders: "/admin/purchase-orders",
  suppliers: "/admin/suppliers",
  proposals: "/admin/proposals",
  products: "/admin/products",
};
export const workOf = (list: Work["list"], needs: string) => WORK.find((x) => x.list === list && x.needs === needs);
