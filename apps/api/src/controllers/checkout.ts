import { buyerAnswers as a } from "@alankara/shared/dto/site";
import { z } from "zod";
import { route } from "@/middleware/router";
import * as checkout from "@/services/checkout";
import * as guest from "@/services/guest";
import * as v from "@/validators/checkout";

export const visitor = (r: Request): checkout.Visitor => {
  // Vercel writes this header itself, so a caller cannot choose it.
  const from = r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return { name: r.headers.get("x-visitor") || from, from };
};
const f = { flush: true };
/** Cart, checkout and the customer's own order. No sign-in: an order opens only with its private link. */
const list = [
  route(
    "POST",
    "/site/cart",
    "public",
    "Prices and stock of a cart, fresh from the server.",
    v.cart,
    (c) => checkout.cart(c.body.lines),
    { response: a.cart },
  ),
  route(
    "POST",
    "/site/checkouts",
    "public",
    "Open a payment page. The same key makes one checkout.",
    v.checkout,
    (c) => checkout.start(c.body, visitor(c.request)),
    { response: a.opened },
  ),
  route(
    "GET",
    "/site/checkouts/:id",
    "public",
    "Whether a checkout is paid.",
    null,
    (c) => checkout.status(c.params.id!),
    { response: a["/site/checkouts/:id"] },
  ),
  route(
    "POST",
    "/site/checkouts/:id/practice-payment",
    "public",
    "Pretend to pay. Works in a practice database only.",
    v.practicePayment,
    (c) => checkout.practicePay(c.params.id!, c.body, visitor(c.request)),
    { response: a.paid, ...f },
  ),
  route(
    "POST",
    "/site/checkouts/:id/order-link",
    "public",
    "The private order link, for the browser that just paid.",
    null,
    (c) => guest.linkOfCheckout(c.params.id!),
    { response: z.object({ token: z.string() }) },
  ),
  route(
    "POST",
    "/site/orders/find",
    "public",
    "Email a private order link. The answer is the same whether or not the order exists.",
    v.findOrder,
    (c) => guest.find(c.body, visitor(c.request)),
    { response: z.object({ sent: z.boolean() }), ...f },
  ),
  route(
    "GET",
    "/site/orders/:token",
    "public",
    "One order, by its private link.",
    null,
    (c) => guest.order(c.params.token!),
    { response: a["/site/orders/:token"] },
  ),
  route(
    "POST",
    "/site/orders/:token/cancel",
    "public",
    "Ask to cancel an order that has not shipped.",
    v.askCancel,
    (c) => guest.askCancel(c.params.token!, c.body.reason),
    { response: z.object({ asked: z.boolean() }) },
  ),
  route(
    "POST",
    "/site/orders/:token/returns",
    "public",
    "Ask to return delivered units.",
    v.askReturn,
    (c) => guest.askReturn(c.params.token!, c.body),
    { response: z.object({ number: z.string() }) },
  ),
  route(
    "POST",
    "/webhooks/practice",
    "public",
    "Receives messages of the practice checkout. Needs a valid signature.",
    null,
    async (c) => checkout.practiceMessage(await c.request.text(), c.request.headers.get("x-practice-signature") ?? ""),
    { response: z.object({ stored: z.boolean() }), ...f },
  ),
];
export default list;
