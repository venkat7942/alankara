import { z } from "zod";
import { stamp } from "./rows";
/** What a visitor of the website may see. Nothing here may name a cost, a supplier, a margin or an internal note. */
const s = z.string(),
  n = z.number(),
  b = z.boolean();
const value = z.union([s, n, b, z.array(s)]);
export const siteImage = z.object({ path: s, alt: s, variant_id: s.nullable(), width: n, height: n });
/** One published version of a product, as stored in `publications`. */
export const siteVersion = z.object({
  slug: s,
  name: s,
  short: s,
  description: s,
  category_id: s.nullable(),
  brand: s,
  origin: s,
  care: s,
  unit: s,
  video: s,
  details: z.record(s, value),
  tags: z.array(s),
  keywords: z.array(s),
  badge: s,
  featured: b,
  mode: z.enum(["sell", "coming_soon"]),
  show_from: s.nullable(),
  sold_out: z.enum(["default", "show", "hide"]),
  sort: n,
  images: z.array(siteImage),
  variants: z.array(
    z.object({
      id: s,
      sku: s,
      title: s,
      options: z.record(s, s),
      price_minor: n.nullable(),
      sale_price_minor: n.nullable(),
      sale_from: s.nullable(),
      sale_to: s.nullable(),
      weight_g: n,
    }),
  ),
  related: z.array(s),
  meta_title: s,
  meta_description: s,
});
export type SiteVersion = z.output<typeof siteVersion>;
export type SiteImage = z.output<typeof siteImage>;

const picture = z.object({ small: s, medium: s, large: s, alt: s, width: n, height: n, variant_id: s.nullable() });
export const REASONS = ["ok", "coming_soon", "no_price", "sold_out", "no_checkout", "not_synced"] as const;
const siteVariant = z.object({
  id: s,
  sku: s,
  title: s,
  options: z.record(s, s),
  price_minor: n.nullable(),
  /** The regular price, only while a sale runs. */
  was_minor: n.nullable(),
  buy: z.enum(REASONS),
  /** Units left, only when few are left or the owner shows exact numbers. */
  left: n.nullable(),
  /** The most one order may take. */
  most: n,
});
export const siteCard = z.object({
  id: s,
  slug: s,
  name: s,
  short: s,
  badge: s,
  image: picture.nullable(),
  second_image: picture.nullable(),
  from_minor: n.nullable(),
  to_minor: n.nullable(),
  was_minor: n.nullable(),
  buy: z.enum(REASONS),
  left: n.nullable(),
  colors: z.array(z.object({ label: s, swatch: s })),
  /** The only variant, so a card can add it to the cart. Null when an option must be chosen. */
  variant_id: s.nullable(),
});
const crumb = z.object({ name: s, slug: s });
export const siteProduct = z.object({
  id: s,
  slug: s,
  name: s,
  short: s,
  description: s,
  brand: s,
  origin: s,
  care: s,
  unit: s,
  video: s,
  badge: s,
  crumbs: z.array(crumb),
  images: z.array(picture),
  options: z.array(z.object({ key: s, label: s, choices: z.array(z.object({ value: s, label: s, swatch: s })) })),
  facts: z.array(z.object({ key: s, label: s, text: s })),
  size_chart: s,
  variants: z.array(siteVariant),
  collections: z.array(crumb),
  related: z.array(siteCard),
  meta_title: s,
  meta_description: s,
  published_at: stamp.nullable(),
});
const link = z.object({ label: s, link: s });
const category = z.object({
  id: s,
  parent_id: s.nullable(),
  name: s,
  name_local: s,
  slug: s,
  description: s,
  image: s,
  featured: b,
  products: n,
});
const collection = z.object({ id: s, name: s, slug: s, description: s, image: s, featured: b, products: n });
export const SORTS = ["featured", "newest", "price_up", "price_down", "name", "name_down", "discount"] as const;
export type Sort = (typeof SORTS)[number];
export const homeSection = z.object({
  id: s,
  kind: z.enum(["banner", "categories", "collection", "featured", "text"]),
  title: s.default(""),
  text: s.default(""),
  button: s.default(""),
  link: s.default(""),
  image: s.default(""),
  collection: s.default(""),
  hidden: b.default(false),
});
export const siteAnswers = {
  "/site/shop": z.object({
    name: s,
    email: s,
    phone: s,
    practice: b,
    checkout: z.enum(["practice", "shopify"]).nullable(),
    assistant: b,
    announcement: z.object({ text: s, link: s }).nullable(),
    navigation: z.array(link),
    footer: z.object({ text: s, links: z.array(link), social: z.array(link) }),
    pages: z.array(s),
    categories: z.array(category),
    collections: z.array(collection),
  }),
  "/site/home": z.object({
    sections: z.array(homeSection.extend({ products: z.array(siteCard) })),
  }),
  "/site/catalog": z.object({
    products: z.array(siteCard),
    total: n,
    page: n,
    pages: n,
    title: s,
    title_local: s,
    description: s,
    crumbs: z.array(crumb),
    price: z.object({ min: n, max: n }).nullable(),
    in_stock: n,
    on_sale: n,
    subcategories: z.array(z.object({ slug: s, name: s, count: n })),
    filters: z.array(
      z.object({
        key: s,
        label: s,
        choices: z.array(z.object({ value: s, label: s, swatch: s, count: n, chosen: b })),
      }),
    ),
  }),
  "/site/products/:slug": z.union([siteProduct, z.object({ moved_to: s })]),
  "/site/pages/:key": z.object({ key: s, title: s, body: s, published_at: stamp }),
  "/site/cards": z.array(siteCard),
  "/site/sitemap": z.object({
    products: z.array(z.object({ slug: s, updated: stamp })),
    categories: z.array(s),
    collections: z.array(s),
    pages: z.array(s),
  }),
};
const cartLine = z.object({
  variant_id: s,
  slug: s,
  name: s,
  /** The chosen color and size in words. */
  options: s,
  sku: s,
  image: picture.nullable(),
  quantity: n,
  price_minor: n.nullable(),
  was_minor: n.nullable(),
  buy: z.enum(REASONS),
  most: n,
});
export type SiteLine = z.output<typeof cartLine>;
const shippingChoice = z.object({ title: s, price_minor: n }).nullable();
const address = z.object({
  name: s.optional(),
  line1: s.optional(),
  line2: s.optional(),
  city: s.optional(),
  state: s.optional(),
  postal_code: s.optional(),
  country: s.optional(),
  phone: s.optional(),
});
/** The cart, the checkout, and one order as its customer sees it. Costs and internal notes are not among the fields. */
export const buyerAnswers = {
  cart: z.object({
    lines: z.array(cartLine),
    /** Variants that left the website. */
    gone: z.array(s),
    ready: b,
    currency: s,
    subtotal_minor: n,
    checkout: z.enum(["practice", "shopify"]).nullable(),
    shipping: shippingChoice,
  }),
  opened: z.object({ id: s, url: s, status: z.enum(["open", "paid", "failed", "expired"]) }),
  "/site/checkouts/:id": z.object({
    id: s,
    provider: z.enum(["practice", "shopify"]),
    status: z.enum(["open", "paid", "failed", "expired"]),
    error: s,
    currency: s,
    subtotal_minor: n,
    shipping: shippingChoice,
    lines: z.array(z.object({ variant_id: s, title: s, quantity: n, unit_price_minor: n })),
    order: z.object({ number: s, total_minor: n }).nullable(),
  }),
  paid: z.object({ status: z.enum(["paid", "failed"]), message: s }),
  "/site/orders/:token": z.object({
    number: s,
    status: s,
    payment_status: s,
    placed_at: stamp,
    currency: s,
    subtotal_minor: n,
    discount_minor: n,
    shipping_minor: n,
    tax_minor: n,
    total_minor: n,
    refunded_minor: n,
    shipping_method: s,
    address,
    lines: z.array(
      z.object({ id: s, title: s, quantity: n, cancelled: n, shipped: n, returnable: n, unit_price_minor: n }),
    ),
    parcels: z.array(
      z.object({
        number: s,
        status: s,
        carrier: s,
        tracking_number: s,
        tracking_url: s,
        shipped_at: stamp.nullable(),
        delivered_at: stamp.nullable(),
      }),
    ),
    returns: z.array(z.object({ number: s, status: s, reason: s, created_at: stamp })),
    reasons: z.array(s),
    cancel_requested_at: stamp.nullable(),
    can_cancel: b,
    can_return: b,
    return_until: stamp.nullable(),
  }),
};
export type CartAnswer = z.output<typeof buyerAnswers.cart>;
export type GuestOrder = z.output<(typeof buyerAnswers)["/site/orders/:token"]>;
const version = z.object({ version: n, live: b, note: s, published_at: stamp, published_by: s.nullable() });
export const PART_KINDS = ["home", "announcement", "navigation", "footer", "filters", "page"] as const;
/** The Website Manager, for staff. */
export const websiteAnswers = {
  "/website": z.object({
    owner_id: s,
    pictures: z.array(z.object({ path: s, url: s, name: s })),
    parts: z.array(
      z.object({
        key: s,
        kind: z.enum(PART_KINDS),
        title: s,
        draft: z.record(s, z.unknown()),
        state: z.enum(["published", "edited", "empty", "not_published"]),
        version: n.nullable(),
        published_at: stamp.nullable(),
        updated_at: stamp,
      }),
    ),
  }),
  "/website/preview": z.object({
    shop: siteAnswers["/site/shop"],
    sections: siteAnswers["/site/home"].shape.sections,
    pages: z.array(z.object({ key: s, title: s, body: s })),
  }),
  "/website/:key/versions": z.array(version),
};
export type HomeSection = z.output<typeof homeSection>;
export type SiteCard = z.output<typeof siteCard>;
export type SiteProduct = z.output<typeof siteProduct>;
export type SiteVariant = z.output<typeof siteVariant>;
