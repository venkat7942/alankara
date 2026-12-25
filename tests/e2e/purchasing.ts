/** Buying: a shop purchase in steps, your own supplier, an order with a payment schedule, a carried shipment and a dispute. */
import type { Page } from "playwright";
import { reveal } from "./menu";
import { photo } from "./photo";
import type { Check } from "./catalog";

export async function purchasing(p: Page, app: string, check: Check, tag = String(Date.now()).slice(-6)) {
  const step = async (label: string) => {
      await p
        .getByRole("navigation", { name: /^Steps/ })
        .getByRole("button", { name: label })
        .click();
      await p.getByRole("heading", { level: 2, name: label, exact: true }).waitFor();
    },
    next = () => p.getByRole("button", { name: "Next", exact: true }).click(),
    saved = () => p.getByRole("status").filter({ hasText: "All changes saved" }).waitFor(),
    /** Opens a small form, fills it by label and sends it. */
    form = async (label: string, values: Record<string, string | boolean> = {}, submit?: string) => {
      const box = p
        .locator("form")
        .filter({ has: p.locator("summary, button, h2, h3", { hasText: new RegExp(`^${label}$`) }) })
        .first();
      await reveal(p, label);
      await box.waitFor();
      if (await box.locator("details:not([open]) > summary").count()) await box.locator("summary").first().click();
      for (const [k, v] of Object.entries(values)) {
        const c = box.getByLabel(new RegExp(`^${k}`)).first();
        if (typeof v === "boolean") await c.setChecked(v);
        else if ((await c.evaluate((e) => e.tagName)) === "SELECT")
          await c.selectOption((await c.locator("option", { hasText: v }).first().getAttribute("value"))!);
        else await c.fill(v);
      }
      const answer = p.waitForResponse((r) => r.url().includes("/api/v1/") && r.request().method() !== "GET");
      answer.catch(() => {});
      await box.getByRole("button", { name: submit ?? label, exact: true }).click();
      const yes = p.locator("dialog.confirm .btn").last();
      await p.waitForTimeout(80);
      if (await yes.isVisible()) await yes.click();
      const r = await answer;
      if (!r.ok()) throw new Error(`${label}: ${r.status()} ${await r.text()}`);
      await p.waitForTimeout(350);
      // The page is read again after a change. A connection that stays open must not hold the test up.
      await p.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
    };

  // A shop purchase, from the bill to the shipment.
  const necklace = `Pearl necklace ${tag}`;
  await p.goto(`${app}/admin/purchase-orders`);
  await p.getByRole("link", { name: "Quick purchase", exact: true }).click();
  await p.getByLabel(/^Shop's name/).fill(`Charminar Pearls ${tag}`);
  await p.getByLabel("City or market").fill("Hyderabad");
  await saved();
  await p.reload();
  check(
    "a refresh keeps the quick purchase",
    (await p.getByLabel(/^Shop's name/).inputValue()) === `Charminar Pearls ${tag}`,
  );
  await next();
  await p.getByLabel(/^Bill number/).fill(`B-${tag}`);
  const upload = p.waitForResponse((r) => r.url().endsWith("/complete"));
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "bill.jpg", mimeType: "image/jpeg", buffer: await photo("#7a4a2b") });
  await upload;
  await p.getByRole("link", { name: "bill.jpg" }).waitFor();
  check("a photo of the bill is kept with the draft", true);
  await next();
  await p.getByRole("button", { name: "Paste from a list" }).click();
  await p.getByLabel(/^One product on each line/).fill(`${necklace}, 10, 1200\nPearl studs ${tag}, 20, 400\nThank you`);
  await p.getByRole("button", { name: "Add these" }).click();
  check(
    "pasted lines are read, and the one that is not understood stays",
    (await p.getByRole("group", { name: /^Product \d/ }).count()) === 2 &&
      (await p.getByText("1 line was not understood").isVisible()),
  );
  await next();
  await p.getByLabel(/^GST on the bill/).fill("600");
  await p.getByLabel(/^Total on the bill/).fill("20000");
  check("a wrong total is explained at once", await p.getByText(/less than the products and GST/).isVisible());
  await step("Review");
  const save = p.getByRole("button", { name: "Save purchase" });
  check("it cannot be saved while the total disagrees", await save.isDisabled());
  await p.getByRole("button", { name: "Fix now Total on the bill" }).click();
  check(
    "Fix now lands on the exact field",
    await p.getByLabel(/^Total on the bill/).evaluate((e) => e === document.activeElement),
  );
  await p.getByLabel(/^Total on the bill/).fill("20600");
  await step("Payment");
  await p.getByLabel("I already paid").check();
  await p.getByLabel(/^How you paid/).fill("UPI");
  await p.getByLabel(/^Reference/).fill(`UPI-${tag}`);
  await next();
  await p.getByLabel(/^Someone brings them/).check();
  await p.getByLabel(/^Who carries it/).fill("Venkat");
  await p.getByRole("button", { name: "Save & Return to Review" }).click();
  await p.getByText("Everything needed is filled in.").waitFor();
  await save.dblclick();
  await p.waitForURL(/purchase-orders\/[0-9a-f-]{36}$/);
  const order = p.url();
  check(
    "a quick purchase becomes an order, a bill, a payment and a shipment",
    (await p.getByText("Quick purchase", { exact: true }).isVisible()) &&
      (await p.locator("#bills tbody tr").count()) === 1 &&
      (await p.locator("#payments tbody tr").count()) === 1 &&
      (await p.locator("#shipments tbody tr").count()) === 1,
  );

  // The carried shipment: no carrier papers, and the import check stays.
  await p.locator("#shipments tbody a").click();
  await p.waitForURL(/shipments\/[0-9a-f-]{36}/);
  const shipment = p.url();
  await form("Mark dispatched");
  await form("Mark in transit");
  await reveal(p, "Mark delivered");
  await p.locator("summary", { hasText: /^Mark delivered$/ }).click();
  await p.getByRole("button", { name: "Mark delivered", exact: true }).click();
  await p
    .getByRole("alert")
    .filter({ hasText: /import compliance/i })
    .waitFor();
  check("carried goods still need the import check", true);
  await form("Record review", { Result: "Cleared", "What was checked": "Declared at the airport" });
  await form("Mark delivered");
  await form("List the cartons", { Number: "1", Grams: "4000" }, "Save cartons");
  await form("Receive and inspect", { Accepted: "8", Damaged: "2" }, "Post receipt");
  await form(
    "Open a dispute",
    { "What is wrong": "Damaged", "What happened": "Two broken in the bag" },
    "Open dispute",
  );
  await form("Settle", { "How did it end": "They send new ones" }, "Save the result");
  await p.goto(shipment);
  await p.getByRole("link", { name: /^Free replacement RPL-/ }).click();
  await p.getByRole("heading", { level: 1, name: /^RPL-/ }).waitFor();
  check(
    "a dispute can end with a free replacement order",
    (await p.getByText("Free replacement", { exact: true }).isVisible()) &&
      (await p.locator("tbody", { hasText: necklace }).count()) > 0,
  );
  await p.goto(order);
  await p.locator("#bills tbody a").first().click();
  await p.getByRole("heading", { name: "Order, goods and bill side by side" }).waitFor();
  check(
    "the bill matches, with its photo and its tax",
    (await p.getByText("Matched", { exact: true }).count()) > 0 &&
      (await p.getByRole("link", { name: "bill.jpg" }).isVisible()),
  );
  await form("Approve for payment");
  check("the recorded payment settles it", (await p.locator("header .pill", { hasText: "Paid" }).count()) === 1);

  // Your own supplier, without an invitation.
  await p.goto(`${app}/admin/suppliers/new`);
  await p.getByLabel(/^Business name/).fill(`Kondapalli Toys ${tag}`);
  await next();
  await p.getByLabel("Phone", { exact: true }).fill("+91 866 5550100");
  await next();
  await p.getByLabel(/^Days to pay/).fill("15");
  await p.getByRole("button", { name: "Save & Exit" }).click();
  await p.waitForURL(/admin\/suppliers$/);
  await p.getByRole("link", { name: `Kondapalli Toys ${tag}` }).click();
  await p.waitForURL(/draft=/);
  await step("Review");
  await p.getByRole("button", { name: "Add supplier" }).click();
  await p.waitForURL(/suppliers\/[0-9a-f-]{36}$/);
  check(
    "an unfinished supplier is picked up again and added",
    (await p.getByRole("heading", { level: 1, name: `Kondapalli Toys ${tag}` }).isVisible()) &&
      (await p.getByText("They have no login.").isVisible()),
  );

  // An order that starts from the supplier, with a schedule that must add up.
  await p.getByRole("link", { name: "New order" }).click();
  await p.waitForURL(/new\?supplier=/);
  check(
    "the order starts with that supplier",
    (
      await p
        .getByRole("combobox", { name: /^Supplier/ })
        .evaluate((e) => (e as HTMLSelectElement).selectedOptions[0]!.text)
    ).includes(tag),
  );
  await next();
  const goods = p.getByRole("group", { name: "Product 1" });
  const known = await goods
    .locator("datalist option")
    .evaluateAll((o, n) => o.map((x) => (x as HTMLOptionElement).value).find((v) => v.includes(n))!, necklace);
  await goods.getByLabel("Product").fill(known);
  await goods.getByText("In your catalog.").waitFor();
  await goods.getByLabel("Quantity").fill("50");
  await goods.getByLabel(/^Price for one/).fill("1100");
  await next();
  await p.getByLabel("Percent").first().fill("40");
  check("a schedule that is not 100% is shown", await p.getByRole("status").filter({ hasText: "110%" }).isVisible());
  await p.getByLabel("Percent").nth(1).fill("60");
  await step("Review");
  await p.getByRole("button", { name: "Make the order" }).click();
  await p.waitForURL(/purchase-orders\/[0-9a-f-]{36}$/);
  await p.getByRole("link", { name: "Edit", exact: true }).click();
  await p.waitForURL(/\/edit$/);
  await step("Products");
  await p.getByRole("group", { name: "Product 1" }).getByLabel("Quantity").fill("60");
  await step("Review");
  await p.getByRole("button", { name: "Save order" }).click();
  await p.waitForURL(/purchase-orders\/[0-9a-f-]{36}$/);
  check("a draft order can be changed", await p.getByText("₹66,000.00").first().isVisible());
  await form("Approve order");
  await form("I sent it to them");
  await form("They accepted", { "What they said": "On the phone" });
  check(
    "the schedule knows what is due now",
    (await p.locator("#schedule tbody tr").first().innerText()).includes("Due since"),
  );

  // Back, Previous and Next follow the list.
  await p.goto(`${app}/admin/purchase-orders?q=Pearls+${tag}`);
  await p.locator("tbody a").first().click();
  await p.waitForURL(/from=/);
  await p.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link").click();
  await p.waitForURL(/purchase-orders\?/);
  check("Back returns to the same filtered list", p.url().includes(tag));
}
