import type { Role } from "../types/actor";
/** Every screen the assistant may open. Nothing else is reachable through it. */
export const PAGES = {
  dashboard: ["Dashboard", "/admin"],
  orders: ["Orders", "/admin/orders"],
  returns: ["Returns", "/admin/returns"],
  customers: ["Customers", "/admin/customers"],
  suppliers: ["Suppliers", "/admin/suppliers"],
  new_supplier: ["Add supplier", "/admin/suppliers/new"],
  quotes: ["Quotes", "/admin/sourcing"],
  proposals: ["Supplier proposals", "/admin/proposals"],
  purchase_orders: ["Purchase orders", "/admin/purchase-orders"],
  new_purchase_order: ["Create purchase order", "/admin/purchase-orders/new"],
  quick_purchase: ["Quick purchase", "/admin/purchase-orders/quick"],
  shipments: ["Inbound shipments", "/admin/shipments"],
  new_shipment: ["Add shipment", "/admin/shipments/new"],
  bills: ["Bills", "/admin/bills"],
  payments: ["Payments", "/admin/payments"],
  products: ["Products", "/admin/products"],
  new_product: ["Add product", "/admin/products/new"],
  categories: ["Categories", "/admin/categories"],
  collections: ["Collections", "/admin/collections"],
  new_collection: ["Add collection", "/admin/collections/new"],
  stock: ["Stock", "/admin/inventory"],
  pricing: ["Pricing", "/admin/pricing"],
  website_manager: ["Website Manager", "/admin/website"],
  website_preview: ["Website preview", "/admin/website/preview"],
  dispatch: ["Dispatch", "/admin/logistics/dispatch"],
  tracking: ["Track parcels", "/admin/logistics/track"],
  shopify: ["Shopify", "/admin/shopify"],
  reports: ["Reports", "/admin/reports"],
  settings: ["Business settings", "/admin/settings"],
  rules: ["Rules", "/admin/settings/rules"],
  fields: ["Fields", "/admin/settings/fields"],
  forms: ["Forms and lists", "/admin/settings/layouts"],
  status_words: ["Status words", "/admin/settings/statuses"],
  warehouses: ["Warehouses", "/admin/settings/warehouses"],
  connections: ["Connections", "/admin/settings/connections"],
  assistant: ["Assistant settings", "/admin/settings/assistant"],
  history: ["History", "/admin/audit"],
  website: ["Your website", "/"],
} as const satisfies Record<string, readonly [label: string, href: string]>;
export type PageKey = keyof typeof PAGES;

/**
 * A suggestion only fills the box. `run` answers it straight from the records, so it works without an AI key and never
 * costs anything. `open` is the screen that does it by hand, offered while the assistant is not set up.
 */
export type Prompt = { text: string; run?: [action: string, input?: Record<string, unknown>]; open?: PageKey };
export type Topic = { key: string; label: string; roles?: Role[]; prompts: Prompt[] };
const ask = (text: string, action: string, input?: Record<string, unknown>): Prompt => ({ text, run: [action, input] });
const tell = (text: string, open: PageKey): Prompt => ({ text, open });

export const TOPICS: Topic[] = [
  {
    key: "products",
    label: "Products",
    roles: ["sales", "procurement"],
    prompts: [
      tell("Add a new product", "new_product"),
      tell("Add multiple products", "quick_purchase"),
      tell("Upload product images", "products"),
      ask("Which products are missing images?", "search_products", { needs: "photo" }),
      ask("Show products missing selling prices", "search_products", { needs: "price" }),
      tell("Create a new category", "categories"),
      tell("Add product variants", "products"),
      tell("Update product descriptions", "products"),
      ask("Show unpublished products", "search_products", { website: "draft" }),
      tell("Publish eligible products", "products"),
      tell("Archive discontinued products", "products"),
      ask("Show products that are ready for sale", "get_readiness_issues", { show: "ready" }),
    ],
  },
  {
    key: "suppliers",
    label: "Suppliers",
    roles: ["procurement", "finance"],
    prompts: [
      tell("Add a new supplier", "new_supplier"),
      ask("Show all suppliers", "search_suppliers"),
      tell("Find a supplier", "suppliers"),
      ask("Compare supplier rates", "compare_suppliers"),
      ask("Show preferred suppliers", "search_suppliers", { order: "most_used" }),
      tell("Show supplier purchase history", "suppliers"),
      tell("Update supplier details", "suppliers"),
      ask("Show outstanding supplier payments", "get_bills", { show: "unpaid" }),
    ],
  },
  {
    key: "purchasing",
    label: "Purchasing",
    roles: ["procurement"],
    prompts: [
      tell("Create a purchase order", "new_purchase_order"),
      tell("Record a direct purchase", "quick_purchase"),
      tell("Upload a supplier invoice", "quick_purchase"),
      tell("Add products from an invoice", "quick_purchase"),
      tell("Record an existing advance payment", "purchase_orders"),
      ask("Review pending purchase orders", "get_purchase_orders", { show: "open" }),
      ask("Show partially delivered purchases", "get_purchase_orders", { show: "partly_received" }),
      ask("Compare purchase prices", "compare_suppliers"),
      ask("Review delayed supplier orders", "get_purchase_orders", { show: "late" }),
    ],
  },
  {
    key: "inventory",
    label: "Inventory",
    prompts: [
      ask("Show my available inventory", "get_inventory", { level: "ok" }),
      ask("Show available sarees", "get_inventory", { search: "saree" }),
      ask("Show low-stock products", "get_inventory", { level: "low" }),
      ask("Show out-of-stock products", "get_inventory", { level: "out" }),
      tell("Receive a shipment", "shipments"),
      tell("Record damaged products", "stock"),
      tell("Prepare an inventory adjustment", "stock"),
      tell("Transfer products between locations", "stock"),
      ask("Show inventory valuation", "get_stock_value"),
      ask("Show products that need replenishment", "get_low_stock"),
    ],
  },
  {
    key: "pricing",
    label: "Pricing",
    roles: ["sales", "finance"],
    prompts: [
      ask("Calculate landed cost", "calculate_landed_cost"),
      tell("Suggest selling prices", "pricing"),
      tell("Calculate a 40% target margin", "pricing"),
      ask("Show products with low margins", "get_margins", { show: "low" }),
      ask("Compare supplier costs", "compare_suppliers"),
      tell("Prepare a promotional price", "products"),
      ask("Show products sold below cost", "get_margins", { show: "below_cost" }),
      ask("Compare product profitability", "get_profitability"),
    ],
  },
  {
    key: "shipping",
    label: "Shipping",
    roles: ["procurement", "warehouse", "finance"],
    prompts: [
      tell("Add a shipment", "new_shipment"),
      tell("Upload freight documents", "shipments"),
      tell("Add tracking information", "shipments"),
      ask("Show shipments in transit", "get_shipments", { show: "moving" }),
      ask("Show delayed shipments", "get_shipments", { show: "late" }),
      ask("Show shipments arriving today", "get_shipments", { show: "due_today" }),
      ask("Review shipment charges", "get_shipments", { show: "to_cost" }),
      tell("Record delivery confirmation", "shipments"),
    ],
  },
  {
    key: "website",
    label: "Website",
    roles: ["sales"],
    prompts: [
      ask("Show my website", "open_page", { page: "website" }),
      tell("Preview a product", "products"),
      tell("Publish selected products", "products"),
      tell("Unpublish selected products", "products"),
      ask("Edit homepage banner", "open_page", { page: "website_manager" }),
      tell("Add a featured collection", "new_collection"),
      tell("Update announcement", "website_manager"),
      ask("Show all pending website readiness issues", "get_readiness_issues"),
      ask("Show products missing mandatory information", "get_readiness_issues", { show: "blocked" }),
    ],
  },
  {
    key: "orders",
    label: "Customer orders",
    roles: ["sales", "fulfillment", "finance"],
    prompts: [
      ask("Show today's orders", "search_orders", { day: "today" }),
      ask("Show today's paid customer orders", "search_orders", { day: "today", show: "paid" }),
      ask("Show orders awaiting payment", "search_orders", { show: "unpaid" }),
      ask("Which orders need packing?", "search_orders", { show: "to_pack" }),
      ask("Show orders ready to ship", "search_orders", { show: "to_ship" }),
      ask("Show unfulfilled orders older than two days", "search_orders", { show: "open", older_than_days: 2 }),
      ask("Generate a picking list", "generate_picking_list"),
      tell("Find an order", "orders"),
      tell("Open order details", "orders"),
      tell("Add tracking to an order", "orders"),
      ask("Show delayed deliveries", "search_orders", { show: "late_delivery" }),
      ask("Review cancellation requests", "search_orders", { show: "cancel" }),
    ],
  },
  {
    key: "returns",
    label: "Returns",
    roles: ["sales", "fulfillment", "warehouse"],
    prompts: [
      ask("Show pending return requests", "get_returns", { show: "requested" }),
      ask("Review a return", "get_returns", { show: "open" }),
      tell("Record a returned product", "orders"),
      ask("Inspect returned goods", "get_returns", { show: "to_inspect" }),
      tell("Prepare a refund", "orders"),
      ask("Show pending refunds", "get_refunds", { show: "pending" }),
    ],
  },
  {
    key: "reports",
    label: "Reports",
    roles: ["sales", "finance"],
    prompts: [
      ask("How much did I sell today?", "get_sales_summary", { period: "today" }),
      ask("Show today's sales and gross profit", "get_sales_summary", { period: "today" }),
      ask("What is my gross profit?", "get_sales_summary", { period: "this_month" }),
      ask("Show this month's sales", "get_sales_summary", { period: "this_month" }),
      ask("Show my top-selling products", "get_profitability", { order: "sales" }),
      ask("Show slow-moving products", "get_slow_stock"),
      ask("Compare this month with last month", "get_sales_summary", { period: "this_month", compare: true }),
      ask("Find unpaid supplier bills", "get_bills", { show: "unpaid" }),
      ask("Give me an end-of-day summary", "get_briefing"),
      ask("What needs my attention today?", "get_recommended_actions"),
    ],
  },
  {
    key: "settings",
    label: "Settings",
    roles: ["admin"],
    prompts: [
      tell("Add a product attribute", "fields"),
      tell("Add a dropdown choice", "fields"),
      tell("Create a new product category", "categories"),
      tell("Change the low-stock threshold", "rules"),
      ask("Update product display settings", "open_page", { page: "forms" }),
      ask("Configure website filters", "open_page", { page: "website_manager" }),
      ask("Show current payment terms", "search_suppliers"),
      ask("Open website settings", "open_page", { page: "website_manager" }),
    ],
  },
];
/** Said on the first page before anything is asked. */
export const STARTERS: Prompt[] = [
  ask("What should I do today?", "get_recommended_actions"),
  ask("What should I do next?", "get_recommended_actions"),
  tell("I purchased 20 sarees for INR 1500 each", "quick_purchase"),
];
const plain = (t: string) =>
  t
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();
const ALL = [...STARTERS, ...TOPICS.flatMap((t) => t.prompts)];
/** The suggestion with exactly these words, if there is one. */
export const promptOf = (text: string) => ALL.find((p) => plain(p.text) === plain(text));
const SMALL = new Set("a an and are be do for i in is me my new of on or show the to what which with".split(" "));
const stems = (t: string) =>
  plain(t)
    .split(" ")
    .filter((w) => !SMALL.has(w))
    .map((w) => w.replace(/(ies|es|s|ing|ed)$/, ""));
/** Suggestions that share words with a question, best first. Only used while there is no AI to understand it. */
export function similar(text: string, most = 4): Prompt[] {
  const wanted = new Set(stems(text));
  return ALL.map((p) => ({ p, hits: stems(p.text).filter((w) => wanted.has(w)).length }))
    .filter((x) => x.hits)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, most)
    .map((x) => x.p);
}
