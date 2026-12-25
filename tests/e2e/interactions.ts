/** The required interactions that no other part covers: F, K, L, P, Q, R and S. Letters are those of the specification. */
import type { Page } from "playwright";
import type { Check } from "./catalog";
import { photo } from "./photo";

export async function interactions(p: Page, app: string, check: Check, tag = String(Date.now()).slice(-6)) {
  const name = `Last lotus saree ${tag}`,
    step = async (label: string) => {
      await p.getByRole("navigation", { name: "Steps of this product" }).getByRole("button", { name: label }).click();
      await p.getByRole("heading", { level: 2, name: label, exact: true }).waitFor();
    },
    wait = () => p.getByRole("status").filter({ hasText: "All changes saved" }).waitFor(),
    category = (label: string) => p.getByRole("radio", { name: new RegExp(`^${label}`) });
  await p.goto(`${app}/admin/products/new`);
  await p.getByLabel("Product name").fill(name);
  await p.getByRole("button", { name: "Start" }).click();
  await p.waitForURL(/edit\?step=category/);
  const id = p.url().split("/").at(-2)!;

  // F: another category asks for other details, and what was filled in is not lost without a question.
  await category("Sarees").check();
  await wait();
  await step("Details");
  await p.getByLabel(/^Description/).fill("Soft silk.");
  await p.getByLabel(/^Fabric/).selectOption({ index: 1 });
  const fabric = await p.getByLabel(/^Fabric/).inputValue();
  await wait();
  await step("Category");
  await category("Earrings").click();
  await p.getByRole("dialog").getByRole("button", { name: "Keep the category" }).click();
  check("F: changing the category asks first, and keeping it changes nothing", await category("Sarees").isChecked());
  await category("Earrings").click();
  await p.getByRole("dialog").getByRole("button", { name: "Change category" }).click();
  await wait();
  await step("Details");
  check(
    "F: the new category asks for its own details, and the old one is named as kept",
    (await p
      .getByLabel(/^Material/)
      .first()
      .isVisible()) && (await p.getByText("Kept from another category").isVisible()),
  );
  await step("Category");
  await category("Sarees").click();
  const again = p.getByRole("dialog").getByRole("button", { name: "Change category" });
  await again.click({ timeout: 1500 }).catch(() => undefined);
  await wait();
  await step("Details");
  check("F: going back finds the first details again", (await p.getByLabel(/^Fabric/).inputValue()) === fabric);

  await step("Photos");
  await p
    .locator('input[type=file][accept^="image"]')
    .setInputFiles([{ name: "lotus.jpg", mimeType: "image/jpeg", buffer: await photo("#8a1f4b") }]);
  await p.locator(".shots li").first().getByLabel("What it shows").fill("A maroon saree");
  await p.getByRole("button", { name: "Save words" }).click();
  await p.locator(".shots li").first().getByAltText("A maroon saree").waitFor();
  await step("Options");
  await p.getByLabel("Royal blue").check();
  await p.getByRole("button", { name: /^Add 1 option/ }).click();
  await p.getByLabel("Weight in grams").first().fill("700");
  await wait();
  await step("Cost and price");
  await p.getByLabel("Price in dollars").first().fill("50");
  await wait();
  await step("Stock");
  await p.getByLabel(/^Royal blue you have/).fill("10");
  await p.getByLabel("Cost of one in dollars").first().fill("20");
  await p.getByLabel("Does Druthion Books already count them?").selectOption({ label: "Yes, send nothing" });
  if (!(await p.getByLabel("Where they are").inputValue()))
    await p.getByLabel("Where they are").selectOption({ index: 1 });
  await p.getByRole("button", { name: "Add stock" }).click();
  await p.getByText("Stock added.").waitFor();
  await step("Review");
  await p
    .locator(".checks li", { hasText: "Import check" })
    .getByRole("button", { name: /Fix now/ })
    .click();
  await p.getByLabel("Result").selectOption("cleared");
  await p.getByRole("button", { name: "Save & Return to Review" }).click();
  await wait();

  // R: complete, but not published. No customer can see it or buy it.
  const guest = await p.context().browser()!.newContext(),
    api = async (path: string, body?: unknown) => {
      const r = body
        ? await guest.request.post(`${app}/api/v1/site/${path}`, { data: body })
        : await guest.request.get(`${app}/api/v1/site/${path}`);
      return { status: r.status(), data: (await r.json()).data };
    },
    mine = await (await p.request.get(`${app}/api/v1/products/${id}`)).json(),
    variant: string = mine.data.variants[0].id,
    line = (quantity: number) => ({ variant_id: variant, quantity, price_minor: 5000 });
  const cart = await api("cart", { lines: [line(1)] }),
    pay = await api("checkouts", { key: crypto.randomUUID(), lines: [line(1)] }),
    found = await api(`catalog?q=${encodeURIComponent(name)}`);
  check(
    "R: a draft is not found, not accepted in a cart and not sold",
    found.data.total === 0 && !cart.data?.ready && pay.status >= 400,
    [found.data?.total, cart, pay.status],
  );
  await step("Review");
  await p.getByRole("button", { name: "Approve & Publish" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Approve & Publish" }).click();
  await p.getByText("Published. Customers see this version now.").waitFor();
  const slug: string = (await api(`catalog?q=${encodeURIComponent(name)}`)).data.products[0].slug,
    left = async () => (await api(`products/${slug}`)).data.variants[0].most as number;

  // N, P: 10 on the shelf, 2 sold, 8 left, and one single deduction when they leave.
  const customer = async (who: string, quantity: string, width = 1280) => {
    const c = await p
        .context()
        .browser()!
        .newContext({ viewport: { width, height: 844 } }),
      g = await c.newPage();
    g.setDefaultTimeout(9000);
    await g.goto(`${app}/products/${slug}`);
    if (quantity !== "1") await g.getByLabel("Quantity").selectOption(quantity);
    await g.getByRole("button", { name: "Add to cart" }).click();
    await g.getByRole("link", { name: `Cart (${quantity})` }).click();
    await g.getByRole("button", { name: "Go to checkout" }).click();
    await g.waitForURL(/checkout\/practice\//);
    const at = (n: string) =>
      g.getByRole("navigation", { name: "Checkout steps" }).getByRole("button", { name: n }).click();
    await g.getByLabel(/^Email/).fill(`${who}.${tag}@example.com`);
    await at("Address");
    await g.getByLabel(/^Full name/).fill(who);
    await g.getByLabel(/^Street/).fill("5 Lotus St");
    await g.getByLabel(/^City/).fill("Phoenix");
    await g.getByLabel(/^State/).selectOption("AZ");
    await g.getByLabel(/^ZIP/).fill("85001");
    await at("Payment");
    await g.getByLabel("The card works").check();
    await at("Review");
    return g;
  };
  const start = await left(),
    first = await customer("Asha", "2");
  await first.getByRole("button", { name: /^Pay / }).click();
  await first.getByRole("heading", { name: "Thank you, your order is in" }).waitFor();
  const number = await first.locator(".s-lead b").innerText(),
    shelf = async () => {
      const d = (await (await p.request.get(`${app}/api/v1/products/${id}`)).json()).data;
      return d.stock.reduce((n: number, s: { on_hand: number }) => n + s.on_hand, 0) as number;
    };
  check(
    "P: 10 units less 2 sold leave 8 for sale, with 10 still on the shelf",
    start === 10 && (await left()) === 8 && (await shelf()) === 10,
    [start, await left(), await shelf()],
  );
  await p.goto(`${app}/admin/orders?q=${number}`);
  await p.getByRole("link", { name: number }).first().click();
  await p.getByRole("button", { name: "Start picking" }).click();
  await p.getByRole("button", { name: "Picked, start packing" }).click();
  await p.getByRole("button", { name: "Parcel is packed" }).click();
  await p.getByText("Ship this parcel").click();
  await p.getByLabel(/^Carrier/).fill("USPS");
  await p.getByLabel(/^Tracking number/).fill(`9500${tag}`);
  await p.getByRole("button", { name: "Mark as shipped" }).dblclick();
  await p.getByRole("button", { name: "Mark delivered" }).click();
  await p.getByRole("button", { name: "Close order" }).waitFor();
  const sales = (await (await p.request.get(`${app}/api/v1/inventory/movements?variant=${variant}`)).json()).data;
  check(
    "P: dispatch takes 2 from the shelf once, even with a double click",
    (await shelf()) === 8 && (await left()) === 8,
    [await shelf(), await left(), sales],
  );

  // Q: seven more are sold, then two people press Pay for the last one at the same moment.
  const seven = await customer("Ravi", "7");
  await seven.getByRole("button", { name: /^Pay / }).click();
  await seven.getByRole("heading", { name: "Thank you, your order is in" }).waitFor();
  const two = await Promise.all([customer("Divya", "1"), customer("Arjun", "1", 390)]);
  await Promise.all(two.map((g) => g.getByRole("button", { name: /^Pay / }).click()));
  const ends = await Promise.all(
    two.map((g) =>
      Promise.race([
        g
          .getByRole("heading", { name: "Thank you, your order is in" })
          .waitFor()
          .then(() => "bought"),
        g
          .getByText(/Nothing was charged/)
          .first()
          .waitFor()
          .then(() => "told"),
      ]).catch((e: Error) => e.message),
    ),
  );
  check(
    "Q: two browsers, one last unit: one order, and the other is told that nothing was charged",
    ends.sort().join() === "bought,told" && (await left()) === 0,
    [ends, await left()],
  );

  // K: a record is made from a related list and starts with what it belongs to.
  await p.goto(`${app}/admin/suppliers`);
  await p.locator('main table a[href^="/admin/suppliers/"]').first().waitFor();
  const makers = await p
    .locator('main table a[href^="/admin/suppliers/"]')
    .evaluateAll((a) => a.map((x) => x.getAttribute("href")!));
  let made = false;
  for (const href of makers) {
    await p.goto(app + href);
    const add = p.locator("#purchase_orders").getByRole("link", { name: "New order" });
    if (!(await add.count())) continue;
    await add.click();
    await p.waitForURL(/purchase-orders\/new\?supplier=/);
    made = (await p.getByRole("combobox", { name: /^Supplier/ }).inputValue()) === href.split("/")[3]!.split("?")[0];
    break;
  }
  check("K: a new order from a supplier's list starts with that supplier", made);
  await p.goto(`${app}/admin/products/${id}`);
  await p.locator("main section table tbody a").first().click();
  await p.waitForFunction((from) => !location.pathname.endsWith(from), id);
  check("K: a record in a related list opens", !(await p.getByText("This page is not here").isVisible()));

  // L and M: beside this record in the same filtered list, and back to that list.
  const list = p.locator('main table a[href^="/admin/products/"]').filter({ hasText: /\w/ }),
    beside = p.getByRole("navigation", { name: "Records in this list" }),
    record = (href: string) => p.waitForURL((u) => u.pathname === href.split("?")[0]);
  await p.goto(`${app}/admin/products?sort=name`);
  await list.nth(1).waitFor();
  const hrefs = await list.evaluateAll((a) => a.map((x) => x.getAttribute("href")!));
  await list.first().click();
  await record(hrefs[0]!);
  await beside.getByText("Previous").waitFor();
  const none = !(await beside.getByRole("link", { name: "Previous" }).count());
  await beside.getByRole("link", { name: "Next" }).click();
  await record(hrefs[1]!);
  await beside.getByRole("link", { name: "Previous" }).click();
  await record(hrefs[0]!);
  check("L: Next and Previous follow the list, and the first record has no Previous", none);

  // S: from the shop to the cart without a mouse.
  const keys = await guest.newPage();
  keys.setDefaultTimeout(9000);
  const focus = async (what: string, find: () => Promise<boolean>) => {
    for (let i = 0; i < 90; i++) {
      if (await find()) return;
      await keys.keyboard.press("Tab");
    }
    throw new Error(`The Tab key never reaches ${what}.`);
  };
  const at = (test: string) => () =>
    keys.evaluate((t) => {
      const e = document.activeElement as HTMLElement;
      return (
        !!e && e !== document.body && new RegExp(t).test((e.textContent || e.getAttribute("aria-label") || "").trim())
      );
    }, test);
  const { products } = (await api("catalog?stock=1")).data;
  await keys.goto(`${app}/shop?q=${encodeURIComponent(products[0].name)}`);
  await focus("the product", () =>
    keys.evaluate(
      (s) => (document.activeElement as HTMLAnchorElement)?.pathname === `/products/${s}`,
      products[0].slug,
    ),
  );
  const ring = await keys.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2;
  });
  await keys.keyboard.press("Enter");
  await keys.waitForURL(new RegExp(`/products/${products[0].slug}`));
  await focus("Add to cart", at("^Add to cart"));
  await keys.keyboard.press("Enter");
  await keys.getByText("Added to your cart.").waitFor();
  await keys.reload();
  await focus("the cart", at("^Cart"));
  await keys.keyboard.press("Enter");
  await keys.waitForURL(/\/cart$/);
  await focus("checkout", at("^Go to checkout"));
  await keys.keyboard.press("Enter");
  await keys.waitForURL(/checkout\/practice\//);
  // The picture of a product fills its card on every page that lists products.
  await keys.goto(`${app}/shop`);
  const small = await keys
    .locator(".s-card")
    .evaluateAll((a) => a.filter((c) => c.querySelector(".s-photo")!.clientWidth < c.clientWidth - 2).length);
  check("S: every product card shows its picture at full width", small === 0, small);
  check("S: a customer reaches the checkout with the keyboard alone, and sees where the focus is", ring);
  await guest.close();
  for (const g of [first, seven, ...two]) await g.context().close();
}
