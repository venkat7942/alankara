/** Filters and search as a customer uses them. Needs more products on sale than fit on one page. */
import type { Page } from "playwright";
import type { Check } from "./catalog";

export async function filters(p: Page, app: string, check: Check) {
  const guest = await p
      .context()
      .browser()!
      .newContext({ viewport: { width: 1280, height: 900 } }),
    g = await guest.newPage();
  g.setDefaultTimeout(9000);
  const side = g.getByRole("complementary", { name: "Filters" }),
    group = (name: string, within = side) => within.getByRole("group", { name, exact: true }),
    total = async () => Number((await g.locator(".s-found [role=status] b").innerText()).split(" ")[0]),
    asked = (test: (q: URLSearchParams) => boolean) => g.waitForURL((u) => test(u.searchParams)),
    settled = () => g.locator('.s-found[aria-busy="false"]').waitFor(),
    /** The number a filter shows beside itself. */
    promised = async (label: ReturnType<typeof group>) =>
      Number(await label.locator("label").first().locator(".num").innerText());
  await g.goto(`${app}/shop`);
  const all = await total(),
    color = group("Color"),
    colors = await color.locator("label").count(),
    first = await promised(color);
  await color.getByRole("checkbox").first().check();
  await asked((q) => !!q.get("f.color"));
  await settled();
  check("a filter shows as many products as it says", (await total()) === first && first < all, [first, await total()]);
  await color.getByRole("checkbox").nth(1).check();
  await asked((q) => q.get("f.color")!.includes(","));
  await settled();
  const two = await total();
  check("a second value of the same filter widens the list", colors > 1 && two > first, [first, two]);
  await side.getByLabel(/^In stock/).check();
  await asked((q) => q.get("stock") === "1");
  await settled();
  const three = await total();
  check("another filter narrows it", three <= two, [two, three]);
  await g
    .getByLabel("Sort")
    .selectOption({ label: "Price, low to high" })
    .catch(() => g.getByLabel("Sort").selectOption({ index: 2 }));
  await asked((q) => !!q.get("sort"));
  await settled();
  check("sorting keeps the filters", (await total()) === three);
  const address = g.url();
  await g.reload();
  check("the address keeps filters and order", g.url() === address && (await total()) === three);
  await g.getByRole("link", { name: "Remove In stock" }).click();
  await asked((q) => !q.has("stock") && !!q.get("f.color"));
  await settled();
  check("one filter can be taken away", (await total()) === two);
  await g.goBack();
  await asked((q) => q.get("stock") === "1");
  await settled();
  check("Back brings it back", (await total()) === three && (await side.getByLabel(/^In stock/).isChecked()));
  await g.getByRole("link", { name: "Clear all" }).click();
  await asked((q) => !q.has("f.color") && !q.has("stock"));
  await settled();
  check("Clear all shows everything again", (await total()) === all);

  await side.getByRole("textbox", { name: "From", exact: true }).fill("20");
  await side.getByRole("textbox", { name: "To", exact: true }).fill("50");
  await side.getByRole("button", { name: "Apply" }).click();
  await asked((q) => q.get("min") === "2000" && q.get("max") === "5000");
  await settled();
  const prices = (await g.locator(".s-price").allInnerTexts()).map((t) =>
    Number(/\$([\d,.]+)/.exec(t)![1]!.replace(",", "")),
  );
  check(
    "a price range shows only prices inside it",
    prices.length > 0 && prices.every((n) => n >= 20 && n <= 50),
    prices,
  );

  await g.goto(`${app}/shop`);
  const names = () => g.locator(".s-card .s-name").allInnerTexts(),
    one = await names();
  await g.getByRole("link", { name: "Next" }).click();
  await asked((q) => q.get("page") === "2");
  await settled();
  await g.waitForFunction((n) => document.querySelector(".s-card .s-name")?.textContent !== n, one[0]);
  const rest = await names();
  check(
    "the pages together show every product once",
    one.length + rest.length === all && !rest.some((n) => one.includes(n)),
    [one.length, rest.length, all],
  );

  await g.getByRole("searchbox").first().fill("SaReE");
  await g.keyboard.press("Enter");
  await asked((q) => q.get("q") === "SaReE");
  const found = await total();
  await group("Color").getByRole("checkbox").first().check();
  await asked((q) => q.get("q") === "SaReE" && !!q.get("f.color"));
  await settled();
  check(
    "search ignores case and can be narrowed with a filter",
    found > 0 && (await total()) <= found && (await total()) > 0,
  );
  for (const strange of ["zzzqqq", "%_'\"<b>", "   "]) {
    const r = await g.goto(`${app}/shop?q=${encodeURIComponent(strange)}`);
    check(
      strange.trim()
        ? `searching for ${strange} finds nothing and offers a way on`
        : "an empty search shows everything",
      r!.ok() &&
        (strange.trim()
          ? (await total()) === 0 &&
            (await g.getByRole("link", { name: /See everything|Clear the filters/ }).isVisible())
          : (await total()) === all),
    );
  }

  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(`${app}/shop`);
  await g.getByRole("button", { name: "Filter", exact: true }).click();
  const drawer = g.getByRole("dialog", { name: "Filters" });
  await group("Color", drawer).getByRole("checkbox").first().check();
  await drawer.getByRole("button", { name: `Show ${first}` }).click();
  check("a phone filters in a panel over the page", !(await drawer.isVisible()) && (await total()) === first);
  await guest.close();
}
