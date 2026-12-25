import { env, providerUrl } from "@/config/env";
import { parseDecimal } from "@/utilities/money";
import { CHECKOUT_KEY } from "../shopify/adapter";
import { call, ProviderError, type CheckoutProvider } from "../types";

// Checked in tests against Shopify's published 2026-10 Storefront schema.
export const CART_CREATE = `mutation CartCreate($input: CartInput!) { cartCreate(input: $input) {
  cart { id checkoutUrl lines(first: 100) { nodes { quantity merchandise { ... on ProductVariant { id } } cost { amountPerQuantity { amount currencyCode } } } } }
  userErrors { field message } warnings { code message }
} }`;
type Answer = {
  cartCreate: {
    cart: {
      id: string;
      checkoutUrl: string;
      lines: {
        nodes: {
          quantity: number;
          merchandise: { id: string };
          cost: { amountPerQuantity: { amount: string; currencyCode: string } };
        }[];
      };
    } | null;
    userErrors: { message: string }[];
    warnings: { code: string; message: string }[];
  };
};
/** The customer pays on Shopify's own page. No card ever reaches us. */
export const shopifyCheckout: CheckoutProvider = {
  async create(cart) {
    const { body } = await call(
      `${providerUrl("shopify", `https://${env().SHOPIFY_SHOP}`)}/api/${env().SHOPIFY_API_VERSION}/graphql.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Shopify-Storefront-Private-Token": env().SHOPIFY_STOREFRONT_TOKEN!,
          ...(cart.visitor ? { "Shopify-Storefront-Buyer-IP": cart.visitor } : {}),
        },
        body: JSON.stringify({
          query: CART_CREATE,
          variables: {
            input: {
              lines: cart.lines.map((l) => ({ merchandiseId: l.externalId, quantity: l.quantity })),
              attributes: [{ key: CHECKOUT_KEY, value: cart.checkoutId }],
            },
          },
        }),
      },
      "Shopify checkout",
    );
    const errors = body.errors as { message: string }[] | undefined;
    if (errors?.length) throw new ProviderError(`Shopify checkout: ${errors[0]!.message.slice(0, 300)}`, false);
    const r = (body.data as Answer).cartCreate;
    if (r.userErrors.length || !r.cart)
      throw new ProviderError(`Shopify checkout: ${r.userErrors[0]?.message ?? "no cart was made"}`, false);
    const there = r.cart.lines.nodes;
    // Shopify lowers a quantity it cannot sell. The customer must see that before the payment page, not on it.
    if (cart.lines.some((l) => there.find((x) => x.merchandise.id === l.externalId)?.quantity !== l.quantity))
      throw new ProviderError("Shopify has fewer of these than our shelf says. Wait a minute and try again.", false);
    const differs = cart.lines.filter((l) => {
      const cost = there.find((x) => x.merchandise.id === l.externalId)!.cost.amountPerQuantity;
      return cost.currencyCode !== cart.currency || parseDecimal(cost.amount) !== l.unitPrice;
    });
    if (differs.length) return { differs: differs.map((l) => l.variantId) };
    if (!r.cart.checkoutUrl.startsWith("https://"))
      throw new ProviderError("Shopify gave a payment address that is not safe.", false);
    return { externalId: r.cart.id, url: r.cart.checkoutUrl };
  },
};
