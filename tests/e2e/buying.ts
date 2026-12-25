/** From the product page to a delivered order and back again, as a guest and as the owner. Needs a product on sale with four or more left. */
import type { Page } from "playwright";
import type { Check } from "./catalog";

export async function buying(p: Page, app: string, check: Check, tag = String(Date.now()).slice(-6)) {
  const guest = await p
      .context()
      .browser()!
      .newContext({ viewport: { width: 390, height: 844 } }),
    g = await guest.newPage();
  g.setDefaultTimeout(9000);
  const get = async (path: string) => (await (await guest.request.get(`${app}/api/v1/site/${path}`)).json()).data;
  const { products } = await get("catalog?sort=newest&stock=1");
  const slug: string = products[0].slug,
    left = async () =>
      (await get(`products/${slug}`)).variants.reduce((n: number, v: { most: number }) => n + v.most, 0) as number,
    before = await left();

  // A guest on a phone: no account, no sign-in.
  await g.goto(`${app}/products/${slug}`);
  await g.getByLabel("Quantity").selectOption("2");
  await g.getByRole("button", { name: "Add to cart" }).click();
  await g.getByText("In your cart: 2.").waitFor();
  await g.getByRole("link", { name: "Cart (2)" }).click();
  await g.waitForURL(/\/cart$/);
  await g.reload();
  check("the cart survives a reload", await g.getByLabel(/^Quantity/).inputValue(), "2");
  await g.getByRole("button", { name: "Go to checkout" }).click();
  await g.waitForURL(/checkout\/practice\//);
  const steps = g.getByRole("navigation", { name: "Checkout steps" }),
    step = (n: string) => steps.getByRole("button", { name: n }).click();
  await g.getByRole("button", { name: "Continue" }).click();
  check("an empty step says what is missing", await g.getByText("Enter an email address like").isVisible());
  await g.getByLabel(/^Email/).fill(`asha.${tag}@example.com`);
  await step("Review");
  check("the review cannot pay with gaps", await g.getByRole("button", { name: /^Pay / }).isDisabled());
  await g.getByRole("button", { name: "Fix address" }).click();
  check(
    "Fix goes to the exact field",
    (await g
      .evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.field === "name")
      .catch(() => false)) ||
      (await g
        .waitForFunction(() => (document.activeElement as HTMLElement)?.dataset.field === "name")
        .then(() => true)),
  );
  await g.getByLabel(/^Full name/).fill("Asha Rao");
  await g.getByLabel(/^Street/).fill("12 Palm Ln");
  await g.getByLabel(/^City/).fill("Phoenix");
  await g.getByLabel(/^State/).selectOption("AZ");
  await g.getByLabel(/^ZIP/).fill("85001");
  await g.reload();
  check("a reload keeps what was typed", (await g.getByLabel(/^City/).inputValue()) === "Phoenix");
  await g.getByRole("button", { name: "Continue" }).click();
  await g.getByLabel("The card is declined").check();
  await g.getByRole("button", { name: "Continue" }).click();
  await g.getByRole("button", { name: /^Pay / }).click();
  await g.getByText("The practice card was declined.").waitFor();
  check("a declined card leaves stock alone", (await left()) === before);
  await step("Payment");
  await g.getByLabel("The card works").check();
  await g.getByRole("button", { name: "Continue" }).click();
  await g.getByRole("button", { name: /^Pay / }).dblclick();
  await g.getByRole("heading", { name: "Thank you, your order is in" }).waitFor();
  const number = await g.locator(".s-lead b").innerText();
  check("a guest pays and gets an order number", /^SO-\d+/.test(number), number);
  check("two fewer are for sale", (await left()) === before - 2, [before, await left()]);
  check("the cart is empty after the order", await g.getByRole("link", { name: "Cart", exact: true }).isVisible());
  await g.getByRole("button", { name: "Track your order" }).click();
  await g.waitForURL(/\/track\/.+/);
  await g.getByRole("heading", { name: "We have your order" }).waitFor();
  const link = g.url();

  // The owner sees it and is led to the end by the next button.
  await p.goto(`${app}/admin/orders?q=${number}`);
  await p.getByRole("link", { name: number }).first().click();
  await p.getByText("Website, practice checkout").waitFor();
  check("the order is in Admin", await p.getByText(`asha.${tag}@example.com`).isVisible());
  await p.getByRole("button", { name: "Start picking" }).click();
  await p.getByRole("button", { name: "Picked, start packing" }).click();
  await p.getByRole("button", { name: "Parcel is packed" }).click();
  await p.getByText("Ship this parcel").click();
  await p.getByLabel(/^Carrier/).fill("USPS");
  await p.getByLabel(/^Tracking number/).fill(`94001${tag}`);
  await p.getByLabel(/^Tracking link/).fill("https://tools.usps.com/go/TrackConfirmAction?tLabels=94001");
  await p.getByRole("button", { name: "Mark as shipped" }).click();
  await p.getByRole("button", { name: "Mark delivered" }).waitFor();
  await g.goto(link);
  await g.getByRole("heading", { name: "Your order is on its way" }).waitFor();
  check("the customer sees the tracking number", await g.getByText(`94001${tag}`).isVisible());
  await p.getByRole("button", { name: "Mark delivered" }).click();
  await p.getByRole("button", { name: "Close order" }).waitFor();
  await g.reload();
  check(
    "the customer sees it delivered",
    await g.getByRole("heading", { name: "Your order was delivered" }).isVisible(),
  );
  check("shipping took nothing twice", (await left()) === before - 2);

  // A second order that the customer regrets.
  await g.goto(`${app}/products/${slug}`);
  await g.getByRole("button", { name: "Buy now" }).click();
  await g.getByRole("button", { name: "Go to checkout" }).click();
  await g.waitForURL(/checkout\/practice\//);
  await g.getByLabel(/^Email/).fill(`asha.${tag}@example.com`);
  await step("Address");
  await g.getByLabel(/^Full name/).fill("Asha Rao");
  await g.getByLabel(/^Street/).fill("12 Palm Ln");
  await g.getByLabel(/^City/).fill("Phoenix");
  await g.getByLabel(/^State/).selectOption("AZ");
  await g.getByLabel(/^ZIP/).fill("85001");
  await step("Payment");
  await g.getByLabel("The card works").check();
  await step("Review");
  await g.getByRole("button", { name: /^Pay / }).click();
  await g.getByRole("button", { name: "Track your order" }).click();
  await g.waitForURL(/\/track\/.+/);
  await g.getByText("Ask to cancel", { exact: true }).click();
  await g.getByLabel(/^Why/).fill("Ordered by mistake");
  await g.getByRole("button", { name: "Ask to cancel this order" }).click();
  await g.getByText("You asked us to cancel this order.").waitFor();
  const second = (await g.getByText(/^Order SO-/).innerText()).match(/SO-\d+/)![0];
  await p.goto(`${app}/admin/orders?q=${second}`);
  await p.getByRole("link", { name: second }).first().click();
  await p.getByRole("heading", { name: "The customer asks to cancel" }).waitFor();
  check("Admin shows the wish and the reason", await p.getByText("Reason: Ordered by mistake").isVisible());
  await p.getByText("Cancel order", { exact: true }).first().click();
  await p.locator("details[open] textarea[name=note]").fill("Customer asked");
  await p.getByRole("button", { name: "Cancel order" }).last().click();
  await p.getByRole("dialog").getByRole("button", { name: "Cancel order" }).click();
  await p
    .getByText("The units go back")
    .waitFor({ state: "detached" })
    .catch(() => undefined);
  await g.waitForTimeout(800);
  await g.reload();
  check(
    "a cancelled order says so and is refunded",
    (await g.getByRole("heading", { name: "This order was cancelled" }).isVisible()) &&
      (await g.getByText("was refunded").isVisible()),
  );
  check("its units are for sale again", (await left()) === before - 2);

  // Finding an order never says whether it exists.
  await g.goto(`${app}/track`);
  await g.getByLabel(/^Order number/).fill("SO-99999");
  await g.getByLabel(/^Email/).fill("nobody@example.com");
  await g.getByRole("button", { name: "Send me the link" }).click();
  check(
    "looking for an order gives nothing away",
    await g
      .getByText("If that order exists")
      .waitFor()
      .then(() => true),
  );
  const over = [];
  for (const path of ["/cart", "/track", new URL(link).pathname]) {
    await g.goto(app + path);
    if (await g.evaluate(() => document.documentElement.scrollWidth > innerWidth)) over.push(path);
  }
  check("nothing is wider than a phone", !over.length, over);
  await guest.close();
}
