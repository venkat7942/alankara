import { z } from "zod";
import { nullable, uuid } from "./fields";

const some = (most: number) => z.number().int().min(0).max(most);
/** What the owner can choose for a batch of sample data. The defaults are the list in the specification. */
export const demoOptions = z
  .object({
    categories: z.array(z.string().max(80)).max(60).default([]),
    products: some(60).default(60),
    suppliers: z.number().int().min(1).max(12).default(8),
    max_variants: z.number().int().min(1).max(12).default(12),
    price_min_minor: nullable(z.number().int().min(0)).default(null),
    price_max_minor: nullable(z.number().int().min(1)).default(null),
    stock_min: some(1000).default(0),
    stock_max: some(1000).default(1000),
    warehouse_id: nullable(uuid).default(null),
    publication: z.enum(["mixed", "all", "drafts"]).default("mixed"),
    customers: some(40).default(30),
    orders: some(120).default(40),
    days: z.number().int().min(1).max(180).default(60),
    purchase_orders: some(30).default(15),
    quick_purchases: some(10).default(5),
    bills: some(30).default(12),
    shipments: some(20).default(8),
    receipts: some(20).default(6),
    returns: some(20).default(5),
    disputes: some(10).default(3),
    images: z.boolean().default(true),
    failed: z.boolean().default(true),
  })
  .refine((o) => !o.price_min_minor || !o.price_max_minor || o.price_min_minor <= o.price_max_minor, {
    path: ["price_max_minor"],
    message: "The highest price must be above the lowest.",
  })
  .refine((o) => o.stock_min <= o.stock_max, {
    path: ["stock_max"],
    message: "The most must be at least the fewest.",
  });
export type DemoOptions = z.output<typeof demoOptions>;
export const demoStart = z.object({ id: uuid, options: demoOptions });
export const demoReset = z.object({ with: z.array(z.string().max(120)).max(500).default([]) });
export const simulation = z.object({
  id: uuid,
  scenarios: z.array(z.number().int().min(1).max(15)).max(15).default([]),
});
export const readiness = z.object({
  kind: z.enum(["all", "website", "inventory", "orders", "finance"]).default("all"),
});
