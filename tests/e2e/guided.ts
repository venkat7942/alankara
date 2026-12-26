/** The assistant without an AI service: one question after the other in the browser, up to the record. */
import type { Page } from "playwright";
import type { Check } from "./catalog";

export async function guided(p: Page, app: string, check: Check, shot: (name: string) => Promise<unknown>) {
  const mark = String(Date.now()).slice(-6),
    box = p.locator(".composer textarea").filter({ visible: true }),
    form = p.locator("form.asks"),
    ready = () => p.locator('.thread[aria-busy="false"]').waitFor(),
    /** Waits for the question, answers it in its own field and sends it. */
    answer = async (question: string | RegExp, text: string) => {
      await form.getByLabel(question).fill(text);
      await form.getByRole("button", { name: "Next" }).click();
    },
    choose = async (question: string | RegExp, option: string) => {
      await form.getByText(question).waitFor();
      await form.getByRole("button", { name: option, exact: true }).click();
    };
  await p.goto(`${app}/admin`);
  await box.fill(`Add Shop name as Havi ${mark}`);
  await box.press("Enter");
  const contact = form.getByLabel("Who do you talk to there?");
  await contact.waitFor();
  await ready();
  check(
    "a sentence opens the form in the chat, with its name taken and the next field ready",
    (await form.getByText(`Havi ${mark}`).isVisible()) &&
      (await p
        .waitForFunction(() => document.activeElement?.matches(".asks input"), null, { timeout: 3000 })
        .then(() => true)
        .catch(() => false)),
  );
  await p.keyboard.type("Ravi");
  await p.keyboard.press("Enter");
  await answer(/phone or WhatsApp/, "+91 98765 43210");
  await choose("What is the email address?", "Skip");
  await answer("In which city is it?", "Dharmavaram");
  await form.getByText("What is the GST number?").waitFor();
  await ready();
  await shot("a-guided-supplier");
  await choose("What is the GST number?", "Skip");
  const card = p.locator(".card.proposed").last();
  await card.getByText("Dharmavaram, IN").waitFor();
  await card.getByRole("button", { name: "Add supplier" }).click();
  await p.locator(".card.done").last().waitFor();
  await p.goto(`${app}/admin/suppliers?q=${mark}`);
  check(
    "the answers become the supplier",
    await p
      .getByRole("link", { name: `Havi ${mark}` })
      .first()
      .waitFor()
      .then(() => true),
  );

  await p.goto(`${app}/admin`);
  await p.setViewportSize({ width: 390, height: 844 });
  await box.fill("I purchased 20 sarees for INR 1500 each");
  await box.press("Enter");
  await answer(/Where did you buy it/, `Havi ${mark}`);
  // When sarees with longer names are known already, it asks which one is meant.
  const fresh = form.getByRole("button", { name: "A new one: sarees" });
  await fresh.or(form.getByText("Is there another product?")).first().waitFor();
  if (await fresh.isVisible()) await fresh.click();
  await choose("Is there another product?", "No");
  await choose("When did you buy it?", "Today");
  await form.getByText("What is the number on the bill?").waitFor();
  await ready();
  const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("the question fits a phone", over <= 0, over);
  await shot("m-guided-purchase");
  await form.getByRole("button", { name: "Back" }).click();
  await form.getByText("When did you buy it?").waitFor();
  check("Back asks the last question again", true);
  await choose("When did you buy it?", "Yesterday");
  await choose("What is the number on the bill?", "No bill number");
  await choose(/How much tax/, "No tax");
  await choose("Have you already paid for it?", "No");
  await choose(/carry the goods/, "No");
  const buy = p.locator(".card.proposed").last();
  await buy.getByText("₹30,000.00").first().waitFor();
  await shot("m-guided-card");
  await buy.getByRole("button", { name: "Record purchase" }).click();
  const sure = p.locator("dialog[open] .btn").last();
  await sure.click({ timeout: 2000 }).catch(() => {});
  await p.locator(".card.done").last().waitFor();
  check("“I purchased 20 sarees…” ends as a recorded purchase", true);
  await p.setViewportSize({ width: 1280, height: 900 });
}
