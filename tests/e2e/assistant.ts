/**
 * The assistant in the browser: the first page, the panel, cards, the settings and the helper of the website.
 * The model is played by a script (apps/api/tests/support/ai.ts). `script` sets what it answers next.
 */
import type { Page } from "playwright";
import type { Reply } from "../../apps/api/tests/support/ai";
import type { Check } from "./catalog";

export async function assistant(p: Page, app: string, check: Check, script: (replies: Reply[]) => unknown) {
  const mark = String(Date.now()).slice(-6),
    box = p.locator(".composer textarea").filter({ visible: true }),
    thread = p.getByRole("log", { name: "Conversation" }),
    ask = async (text: string, replies: Reply[] = []) => {
      await script(replies);
      await box.fill(text);
      await box.press("Enter");
      await p
        .locator('.thread[aria-busy="true"]')
        .waitFor({ timeout: 3000 })
        .catch(() => {});
      await p.locator('.thread[aria-busy="false"]').waitFor();
    },
    does = (name: string, input: object = {}): Reply => ({ calls: [{ name, input }] }),
    wide = async (what: string) => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${what} fits the screen`, over <= 0, over);
    };

  await p.goto(`${app}/admin`);
  await p.getByLabel("What would you like to accomplish today?").waitFor();
  await p.getByRole("button", { name: "Inventory", exact: true }).click();
  await p.getByRole("button", { name: "Show my available inventory" }).click();
  check(
    "a suggestion fills the box, puts the cursor there and sends nothing",
    (await box.inputValue()) === "Show my available inventory" &&
      (await box.evaluate((e) => e === document.activeElement)) &&
      (await thread.count()) === 0,
  );
  await box.press("Shift+Enter");
  check("Shift and Enter starts a new line", (await box.inputValue()).endsWith("\n") && (await thread.count()) === 0);
  await ask("Show my available inventory");
  await thread.getByRole("heading", { name: /^Stock you can sell/ }).waitFor();
  check("a suggestion is answered with real stock", (await thread.getByRole("row").count()) > 1);

  const supplier = `Lotus Looms ${mark}`;
  await ask("Add a new supplier", [does("create_supplier"), { text: "What is the supplier called?" }]);
  await thread.getByText("Still needed").waitFor();
  check(
    "what is missing is said, and nothing is made up",
    await thread.getByText("The name of the supplier").isVisible(),
  );
  await ask(supplier, [does("create_supplier", { name: supplier, city: "Dharmavaram" }), { text: "Check the card." }]);
  const card = p.locator(".card.proposed").filter({ hasText: supplier });
  await card.locator("summary", { hasText: "Change values" }).click();
  await card.getByLabel("Contact").fill("Ravi Teja");
  await card.getByRole("button", { name: "Use these values" }).click();
  await card.getByText("Ravi Teja").waitFor();
  check("a value is corrected on the card itself", true);
  await card.getByRole("button", { name: "Add supplier" }).dblclick();
  const done = p.locator(".card.done").filter({ hasText: supplier });
  await done.getByRole("link").first().click();
  await p.waitForURL(/suppliers\/[0-9a-f-]{36}$/);
  await p.getByRole("heading", { level: 1, name: supplier }).waitFor();
  check("a card pressed twice adds the supplier once and links to it", true);
  await p.goto(`${app}/admin/suppliers?q=${encodeURIComponent(supplier)}`);
  await p.getByRole("link", { name: supplier }).first().waitFor();
  const listed = await p.getByRole("link", { name: supplier }).count();
  check("the supplier is in the list once", listed === 1, listed);

  await p.getByRole("button", { name: "Assistant", exact: true }).click();
  const panel = p.getByRole("complementary", { name: "Assistant" });
  check(
    "the same conversation goes on beside other pages",
    await panel.getByText("What is the supplier called?").isVisible(),
  );
  await wide("the panel beside a page");
  await panel.getByRole("button", { name: "Larger" }).click();
  await wide("the large panel");
  await panel.getByRole("button", { name: "Smaller" }).click();
  await ask("Open the product list", [does("open_page", { page: "products" }), { text: "It is open." }]);
  await p.waitForURL(/admin\/products$/);
  check("“open” opens the page and the conversation stays", await panel.getByText("It is open.").isVisible());
  await p.reload();
  await panel.getByText("It is open.").waitFor();
  check("the panel and its conversation are still there after a reload", true);

  await script([{ text: "The first part and then a long rest", slow: 4000 }]);
  await box.fill("Tell me a lot");
  await box.press("Enter");
  await panel.getByText("The first part").waitFor();
  await panel.getByRole("button", { name: "Stop" }).click();
  await panel.getByText("Stopped.").waitFor();
  check("Stop ends the answer and keeps what was said", await panel.getByText(/The first part/).isVisible());
  await ask("Hello", [{ status: 529 }, { status: 529 }]);
  check("a service that is down is said plainly", await panel.getByText(/has a problem right now/).isVisible());

  await panel.getByRole("button", { name: "New", exact: true }).click();
  await panel.getByText(/You check and confirm every change/).waitFor();
  await panel.getByRole("button", { name: "History" }).click();
  await panel.getByRole("button", { name: "Show my available inventory", exact: true }).first().click();
  await panel.getByRole("heading", { name: /^Stock you can sell/ }).waitFor();
  check(
    "an earlier conversation opens again, with its cards as they are now",
    (await panel.locator(".card.done").count()) === 1,
  );

  // A bill attached as a file. The CSV is read by our own code.
  await panel.getByRole("button", { name: "New", exact: true }).click();
  await panel.locator('input[type="file"]').setInputFiles({
    name: "goods.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`name,quantity,price\nBrass bell ${mark},5,250\nBrass lamp ${mark},2,900\n`),
  });
  await panel.getByText(/^goods\.csv/).waitFor();
  const [sent] = await Promise.all([
    p.waitForRequest((r) => r.url().endsWith("/assistant/messages")),
    panel.getByRole("button", { name: "Send" }).click(),
  ]);
  await panel.getByRole("button", { name: "Send" }).waitFor();
  await ask("Read it", [
    does("read_bill", { file: sent.postDataJSON().files[0] }),
    { text: "Please look at the draft." },
  ]);
  await panel.getByText(`Brass bell ${mark}`).first().waitFor();
  check(
    "an attached list is read into a draft that says what is missing",
    await panel.getByText("Still needed").isVisible(),
  );

  await ask("Low stock from 4 units", [does("change_rules", { low_stock_at: 4 }), { text: "Check the card." }]);
  const high = panel.locator(".card.proposed").last();
  await high.getByRole("button", { name: "Save rules" }).click();
  await panel.locator(".card.done").last().waitFor();
  await panel.press("Escape").catch(() => {});
  if (await panel.isVisible()) await panel.getByRole("button", { name: "Minimize" }).click();
  const button = p.getByRole("button", { name: "Assistant", exact: true });
  await button.waitFor();
  // The focus moves right after the button is drawn.
  const focused = await p
    .waitForFunction(() => document.activeElement?.classList.contains("launcher"), null, { timeout: 2000 })
    .then(() => true)
    .catch(() => false);
  check("minimized, the button is back and has the focus", focused);

  await p.goto(`${app}/admin/settings/assistant`);
  await script([{ text: "ok" }]);
  await p.getByRole("button", { name: "Test connection" }).click();
  await p.getByText("The connection works.").waitFor();
  check("the settings test the connection and never show the key", !(await p.content()).includes("sk-ai-test"));

  // On a phone.
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${app}/admin/orders`);
  await p.getByRole("button", { name: "Assistant", exact: true }).click();
  await ask("Show my available inventory");
  await wide("the panel on a phone");
  await p.goto(`${app}/admin`);
  await box.waitFor();
  await wide("the first page on a phone");
  await p.setViewportSize({ width: 1280, height: 900 });

  // The helper of the website, for someone who is not signed in.
  const guest = await (
    await p
      .context()
      .browser()!
      .newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  await guest.goto(app);
  await script([{ calls: [{ name: "find_products", input: {} }] }, { text: "These are our pieces." }]);
  await guest.getByRole("button", { name: "Ask us" }).click();
  await guest.getByPlaceholder("What are you looking for?").fill("What do you have?");
  await guest.keyboard.press("Enter");
  await guest.getByText("These are our pieces.").waitFor();
  const found = guest.locator(".s-offers a");
  check("the website's helper shows real products", (await found.count()) > 0);
  await script([does("order_help"), { text: "You can follow it here." }]);
  await guest.getByPlaceholder("What are you looking for?").fill("Where is my order?");
  await guest.keyboard.press("Enter");
  await guest.getByRole("link", { name: "Track my order" }).click();
  await guest.waitForURL(/\/track$/);
  check("an order question leads to the page that checks the email first", true);
  await guest.context().close();
}
