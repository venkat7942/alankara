import type { Answer } from "@alankara/shared/dto/answers";
/** Whether the store answers, above every Shopify page. */
export default function ShopifyState({
  shop,
  connected: on,
  domain,
}: Pick<Answer<"/integrations/shopify">, "shop" | "connected" | "domain">) {
  return !on ? (
    <div className="box stack tight">
      <p className="strong">Shopify is not connected.</p>
      <p>
        Add SHOPIFY_SHOP, SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET to the environment. The README shows where to find
        them. Everything except publishing and orders works without it, and changes wait here until then.
      </p>
    </div>
  ) : shop && "error" in shop ? (
    <p className="error">Shopify did not answer: {shop.error}</p>
  ) : (
    shop && (
      <p className="good">
        Connected to {shop.name} ({domain}).
      </p>
    )
  );
}
