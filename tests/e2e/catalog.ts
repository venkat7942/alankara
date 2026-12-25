/** The product steps, configurable fields and lists, as one person uses them. Runs against any started copy of the app. */
import type { Page } from "playwright";
import { photo } from "./photo";

export type Check = (name: string, ok: unknown, got?: unknown) => void;
const wait = (p: Page) => p.getByRole("status").filter({ hasText: "All changes saved" }).waitFor();
export async function catalog(p: Page, app: string, check: Check, tag = String(Date.now()).slice(-6)) {
  const name = `Emerald Silk Saree ${tag}`,
    step = async (label: string) => {
      await p.getByRole("navigation", { name: "Steps of this product" }).getByRole("button", { name: label }).click();
      await p.getByRole("heading", { level: 2, name: label, exact: true }).waitFor();
    },
    state = (label: string) =>
      p.getByRole("navigation", { name: "Steps of this product" }).getByRole("button", { name: label }).innerText();

  // D and E: a field and its choice, added in Configurations.
  await p.goto(`${app}/admin/settings/fields/new?for=product`);
  await p.getByLabel(/^Name/).fill(`Weave ${tag}`);
  await p.getByLabel(/^Section/).fill("Material");
  await p.getByLabel("Ask it for every category").uncheck();
  await p.getByLabel("Sarees", { exact: true }).check();
  await p.getByLabel("Customers can filter by it").check();
  await p.getByRole("button", { name: "Save and add the choices" }).click();
  await p.waitForURL(/fields\/[0-9a-f-]{36}/);
  for (const c of ["Banarasi", "Ikat"]) {
    await p.locator("summary", { hasText: "Add a choice" }).click();
    await p.getByLabel("Text", { exact: true }).first().fill(c);
    await p.getByRole("button", { name: "Add choice" }).click();
    await p.locator(".arrange li", { hasText: c }).waitFor();
  }
  await p
    .locator(".arrange li")
    .nth(1)
    .getByRole("button", { name: /^Move up/ })
    .click();
  // The new order shows at once. The buttons work again when it is saved, and only then is a reload fair.
  await p
    .locator(".arrange li")
    .first()
    .filter({ hasText: "Ikat" })
    .getByRole("button", { name: /^Move down/, disabled: false })
    .waitFor();
  await p.reload();
  check("a choice can be added and moved", await p.locator(".arrange li").first().filter({ hasText: "Ikat" }).count());

  // A: eight steps.
  await p.goto(`${app}/admin/products/new`);
  await p.getByLabel("Product name").fill(name);
  await p.getByRole("button", { name: "Start" }).click();
  await p.waitForURL(/edit\?step=category/);
  const id = p.url().split("/").at(-2)!;
  await step("Stock");
  check(
    "a blocked step says why and offers the way out",
    await p.getByRole("button", { name: "Choose the options" }).isVisible(),
  );
  await step("Category");
  await p.getByLabel(/^Sarees/).check();
  await wait(p);
  await p.getByRole("button", { name: "Next", exact: true }).click();
  await p.getByLabel(/^Description/).fill("Handwoven silk with a gold border.");
  check("a new field appears in the product form", await p.getByLabel(`Weave ${tag}`).isVisible());
  await p.getByLabel(`Weave ${tag}`).selectOption({ label: "Ikat" });
  await p.getByLabel(/^Fabric/).selectOption({ index: 1 });
  await wait(p);
  // C: a refresh keeps the draft and the step.
  await p.reload();
  check(
    "a refresh keeps the draft and the step",
    (await p.getByLabel(/^Description/).inputValue()) === "Handwoven silk with a gold border." &&
      (await p.getByLabel(`Weave ${tag}`).inputValue()) === "ikat",
  );
  await step("Photos");
  await p.locator("input[type=file]").setInputFiles([
    { name: "front.jpg", mimeType: "image/jpeg", buffer: await photo("#0f6b4f") },
    { name: "back.jpg", mimeType: "image/jpeg", buffer: await photo("#c99a2e") },
  ]);
  await p.locator(".shots li").nth(1).waitFor();
  await p.locator(".shots li").nth(1).getByRole("button", { name: "Move earlier" }).click();
  await p.locator(".shots li").first().getByAltText("back.jpg").waitFor();
  await p.locator(".shots li").first().getByLabel("What it shows").fill("The gold pallu");
  await p.getByRole("button", { name: "Save words" }).click();
  await p.locator(".shots li").first().getByAltText("The gold pallu").waitFor();
  await step("Options");
  await p.getByLabel("Emerald green").check();
  await p.getByLabel("Royal blue").check();
  await p.getByRole("button", { name: "Add 2 options" }).click();
  await p.locator("fieldset", { hasText: "I sell this one" }).nth(1).waitFor();
  for (const n of [0, 1]) await p.getByLabel("Weight in grams").nth(n).fill("700");
  await wait(p);
  await step("Cost and price");
  await p.getByLabel("Price in dollars").first().fill("89.50");
  await p.getByRole("button", { name: "Use $89.50 for all 2" }).click();
  await wait(p);
  await step("Stock");
  await p.getByLabel(/^Emerald green you have/).fill("10");
  await p.getByLabel("Cost of one in dollars").first().fill("31");
  await p.getByLabel("Does Druthion Books already count them?").selectOption({ label: "Yes, send nothing" });
  if (!(await p.getByLabel("Where they are").inputValue()))
    await p.getByLabel("Where they are").selectOption({ index: 1 });
  await p.getByRole("button", { name: "Add stock" }).click();
  await p.getByText("Stock added.").waitFor();
  await step("Website");
  await p.getByLabel("Festive Collection").check();
  await wait(p);
  await step("Review");
  check(
    "publishing waits for what is missing",
    (await p.getByRole("button", { name: "Approve & Publish" }).isDisabled()) &&
      (await p.locator(".checks li", { hasText: "Import check" }).isVisible()),
  );
  // B: back to an earlier step from the review and return.
  await p
    .locator(".checks li", { hasText: "Import check" })
    .getByRole("button", { name: /Fix now/ })
    .click();
  check(
    "Fix now puts the cursor in the field",
    await p.getByLabel("Result").evaluate((e) => e === document.activeElement),
  );
  await p.getByLabel("Result").selectOption("cleared");
  await p.getByRole("button", { name: "Save & Return to Review" }).click();
  await p.getByRole("heading", { level: 2, name: "Review", exact: true }).waitFor();
  await wait(p);
  await step("Details");
  await p.getByLabel(/^Short description/).fill("Emerald silk, gold border");
  await p.getByRole("button", { name: "Save & Return to Review" }).click();
  await p.locator(".group", { hasText: "Emerald silk, gold border" }).first().waitFor();
  await step("Cost and price");
  await p.getByLabel("Price in dollars").first().fill("94");
  await p.getByRole("button", { name: "Save & Return to Review" }).click();
  await p.locator(".group", { hasText: "$94.00" }).first().waitFor();
  check("an earlier step can be changed and returns to the review", (await state("Details")).includes("Completed"));
  await p.goBack();
  await p.getByRole("heading", { level: 2, name: "Cost and price", exact: true }).waitFor();
  check(
    "the browser's own Back button moves between steps",
    (await p.getByLabel("Price in dollars").first().inputValue()) === "94.00",
  );
  await step("Review");
  await p.getByRole("button", { name: "Approve & Publish" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Approve & Publish" }).click();
  await p.getByText("Published. Customers see this version now.").waitFor();
  check("a finished product is published", true);

  // A change after publishing waits until it is published.
  await step("Website");
  await p.getByLabel("Label on the card").fill("Handmade");
  await wait(p);
  await step("Review");
  check("a later change is named and not public yet", await p.getByText(/Changed since then/).isVisible());
  await p.getByRole("button", { name: "Publish Changes" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Publish changes" }).click();
  await p.getByText("Published. Customers see this version now.").waitFor();

  // J, K: the record page and moving through a filtered list.
  await p.goto(`${app}/admin/products?website=published&sort=name`);
  await p.getByRole("link", { name }).click();
  await p.waitForURL(/from=/);
  await p.getByRole("heading", { level: 1, name }).waitFor();
  check(
    "the record shows its related lists with numbers",
    (await p.locator("#variants h2").innerText()).includes("(2)"),
  );
  await p.getByRole("link", { name: "Catalog" }).last().click();
  await p.waitForURL(/website=published&sort=name/);
  check("Back returns to the same filtered list", (await p.getByLabel("Website").inputValue()) === "published");
  return { id, name };
}
