/** Demo data, the business simulation and the readiness check, through their own buttons. */
import type { Page } from "playwright";
import type { Check } from "./catalog";
import { filters } from "./filters";

export async function readiness(p: Page, app: string, check: Check) {
  const fits = async (what: string) => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${what} fits the screen`, over <= 0, over);
    },
    set = p.getByRole("row", { name: /Sample data/i });
  await p.goto(`${app}/admin/settings/demo`);
  const few = {
    Products: "30",
    "Most sizes and colors": "2",
    Suppliers: "2",
    "Purchase orders": "2",
    "Quick purchases": "1",
    "Inbound shipments": "1",
    "Deliveries already": "1",
    "Supplier bills": "1",
    Disputes: "0",
    Customers: "2",
    "Customer orders": "2",
    Returns: "0",
  };
  for (const [label, value] of Object.entries(few))
    await p.getByRole("spinbutton", { name: new RegExp(`^${label}`) }).fill(value);
  await p.getByRole("button", { name: "Preview demo data" }).click();
  await p.getByRole("heading", { name: "This would make" }).waitFor();
  check(
    "the preview lists the products and makes nothing",
    (await p.getByText("The products (30)").count()) === 1 && !(await set.count()),
  );
  await p.getByRole("button", { name: "Generate demo data" }).click();
  await p.getByRole("button", { name: /^Remove / }).waitFor({ timeout: 120_000 });
  check("the demo data is complete", await p.getByRole("cell", { name: "Complete" }).isVisible());
  await filters(p, app, check);
  await p.getByRole("link", { name: /^View records of/ }).click();
  await p.getByText("Products (30)").click();
  const product = p.locator("details[open] li a").first(),
    name = await product.innerText();
  await product.click();
  await p.getByRole("heading", { name, level: 1 }).waitFor();
  check("a sample record opens from the list", true);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${app}/admin/settings/demo`);
  await fits("Demo data on a phone");
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.getByRole("button", { name: /^Remove / }).click();
  await p.getByRole("button", { name: "Go back" }).click();
  check("going back removes nothing", (await p.getByRole("button", { name: /^Remove / }).count()) === 1);
  await p.getByRole("button", { name: /^Remove / }).click();
  await p.getByRole("button", { name: "Remove sample data" }).click();
  await p.getByText("None yet.").waitFor({ timeout: 60_000 });
  check(
    "the set is removed and a new one can be made",
    await p.getByRole("button", { name: "Generate demo data" }).isVisible(),
  );

  await p.getByRole("link", { name: "Open Business readiness" }).click();
  await p.getByText("Choose situations (all)").click();
  await p.getByLabel("Low stock and buying more").check();
  await p.getByLabel("Two customers want the last one").check();
  await p.getByRole("button", { name: "Run business simulation" }).click();
  await p.getByRole("heading", { name: /^Business simulation,/ }).waitFor({ timeout: 90_000 });
  const proof = p.locator(".check-list > li");
  check(
    "the two chosen situations are played and pass",
    (await proof.count()) === 2 &&
      (await proof.getByText("Passed", { exact: true }).first().isVisible()) &&
      !(await proof.getByText("Failed", { exact: true }).count()),
  );
  await p.getByText("Steps and proof").last().click();
  check(
    "each result shows what was expected and what was found",
    await p.getByRole("cell", { name: "Last saree is sold out. Nothing was charged." }).first().isVisible(),
  );
  await p.getByRole("link", { name: "View or remove its records" }).click();
  await p.getByRole("heading", { name: /^Records of/ }).waitFor();
  await p.getByRole("button", { name: /^Remove / }).click();
  await p.getByRole("button", { name: "Remove sample data" }).click();
  await p.getByText("None yet.").waitFor({ timeout: 60_000 });

  await p.goto(`${app}/admin/reports/readiness`);
  await p.getByRole("button", { name: "Run readiness check" }).click();
  await p.getByRole("heading", { name: /^Everything,/ }).waitFor({ timeout: 60_000 });
  const pay = p.locator(".check-list > li").filter({ hasText: "Customers can pay through Shopify" });
  check(
    "without Shopify the checkout is blocked, not passed",
    await pay.getByText("Blocked", { exact: true }).isVisible(),
  );
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByRole("button", { name: "Export results" }).click(),
  ]);
  check("the results can be exported", /^readiness-all-.*\.csv$/.test(file.suggestedFilename()));
  await pay.getByRole("button", { name: /^Check again/ }).click();
  await p.getByText(/^Compared with/).waitFor({ timeout: 60_000 });
  check("a second check is compared with the first", await p.getByText(/0 fixed, 0 new/).isVisible());
  await pay.getByRole("link", { name: /^Fix now/ }).click();
  await p.waitForURL(/settings\/connections$/);
  check("Fix now opens the page where it is put right", true);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${app}/admin/reports/readiness`);
  await fits("Business readiness on a phone");
  await p.setViewportSize({ width: 1280, height: 900 });
}
