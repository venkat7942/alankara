/** The Website Manager and the website, as the owner and as a customer. Runs against any started copy of the app. */
import type { Page } from "playwright";
import type { Check } from "./catalog";
import { photo } from "./photo";

export async function website(p: Page, app: string, check: Check, tag = String(Date.now()).slice(-6)) {
  const guest = await p.context().browser()!.newContext(),
    g = await guest.newPage(),
    title = `Silk for the season ${tag}`;
  const publish = async () => {
    await p.getByRole("button", { name: "Publish changes" }).click();
    await p.getByRole("dialog").getByRole("button", { name: "Publish changes" }).click();
    await p.getByText("Published. Customers see it now.").waitFor();
  };
  // G: a banner with a picture, seen by customers only after publishing.
  await p.goto(`${app}/admin/website/home`);
  await p.getByRole("button", { name: /^Edit/ }).first().click();
  await p.getByLabel(/^Heading/).fill(title);
  await p.getByRole("button", { name: /^(Add a|Replace) picture$/ }).click();
  await p
    .getByLabel(/^Add picture/)
    .setInputFiles({ name: `banner-${tag}.jpg`, mimeType: "image/jpeg", buffer: await photo("#0a6b4a") });
  await p.locator(".wide-shot").waitFor();
  await p.getByRole("button", { name: "Save draft" }).click();
  await p.getByText("Draft saved.").waitFor();
  await g.goto(app);
  check("a saved banner stays private", !(await g.getByText(title).count()));
  await p.getByRole("link", { name: "Preview" }).click();
  await p.getByRole("heading", { name: title }).waitFor();
  const widths: number[] = [];
  for (const d of ["Desktop", "Tablet", "Phone"]) {
    await p.getByRole("button", { name: d }).click();
    widths.push(await p.locator(".shop").evaluate((x: HTMLElement) => x.offsetWidth));
  }
  check("the preview has three widths", widths[0]! > widths[1]! && widths[1]! > widths[2]!, widths);
  await p.getByRole("link", { name: "Edit the home page" }).click();
  await p.waitForURL(/website\/home/);
  await publish();
  await g.reload();
  check("a published banner is on the website", await g.getByRole("heading", { level: 1, name: title }).isVisible());
  check(
    "its picture loads",
    await g.locator(".s-hero img").evaluate(async (i: HTMLImageElement) => {
      await i.decode();
      return i.naturalWidth > 0;
    }),
  );
  // Order and hiding.
  await p
    .getByRole("button", { name: /^Move down/ })
    .first()
    .click();
  await p.getByRole("button", { name: /^Hide/ }).last().click();
  await publish();
  await g.reload();
  check("a section can be moved", (await g.locator("main h1").innerText()) !== title);
  await p.reload();
  await p.getByRole("button", { name: "Restore" }).first().click();
  await p.getByRole("dialog").getByRole("button", { name: "Restore to draft" }).click();
  await p.getByText("Changes not published").waitFor();
  check(
    "an earlier version comes back into the draft",
    (await p.locator(".arrange li b").first().innerText()) === title,
  );
  await publish();
  // A page exists for customers once it has text.
  await p.goto(`${app}/admin/website/about`);
  await p.getByLabel(/^Text/).fill(`We work with weavers.\n\n## Where\n\n- Pochampally\n- Kanchipuram ${tag}`);
  await publish();
  await g.goto(`${app}/pages/about`);
  check(
    "a page shows its text",
    await g
      .getByRole("listitem")
      .filter({ hasText: `Kanchipuram ${tag}` })
      .isVisible(),
  );
  // The menu, the footer and every link in them.
  await p.goto(`${app}/admin/website`);
  await p.getByRole("heading", { name: "Pages and policies" }).waitFor();
  const all = p.getByRole("button", { name: "Publish all changes" });
  if (await all.count()) {
    await all.click();
    await p.getByRole("dialog").getByRole("button", { name: "Publish changes" }).click();
    await p.getByText("Everything here is published.").waitFor();
  }
  await g.goto(app);
  const links = await g
    .locator(".shop a[href^='/']")
    .evaluateAll((a) => [...new Set(a.map((x) => x.getAttribute("href")!))]);
  const dead: string[] = [];
  await Promise.all(links.map(async (l) => (await guest.request.get(app + l)).ok() || dead.push(l)));
  check(`every link of the home page opens (${links.length})`, !dead.length, dead);
  await guest.close();
}
