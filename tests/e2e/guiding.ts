/** What's next: the dashboard's recommendations, figures and quick actions, and the panel on every record. */
import type { Page } from "playwright";
import type { Check } from "./catalog";

export async function guiding(p: Page, app: string, check: Check) {
  const home = async () => {
      await p.goto(`${app}/admin`);
      await p.getByRole("heading", { name: "Recommended next steps" }).waitFor();
    },
    // The returns page has more tables; an empty list has none.
    listed = async () => {
      const part = p.locator("main section").filter({ has: p.getByRole("heading", { name: "Open customer returns" }) });
      return ((await part.count()) ? part : p.locator("main"))
        .locator("table")
        .first()
        .locator("tbody tr:has(a)")
        .count();
    },
    opens = async (href: string) => {
      const answer = await p.goto(new URL(href, app).href);
      await p.getByRole("heading", { level: 1 }).waitFor();
      // No answer means the same page, scrolled to one of its parts.
      return (answer?.ok() ?? true) && !(await p.getByText("This page is not here").isVisible());
    };

  await home();
  const steps = await p.locator(".steps-list li").evaluateAll((all) =>
    all.map((li) => ({
      count: Number(li.querySelector("b")!.textContent),
      what: li.querySelector("span")!.textContent!,
      href: li.querySelector("a")!.getAttribute("href")!,
    })),
  );
  check("the dashboard recommends something", steps.length > 0);
  const wrong: string[] = [];
  for (const { count, what, href } of steps) {
    await home();
    await p.locator(`.steps-list a[href="${href}"]`).click();
    await p.getByRole("status").filter({ hasText: "Only:" }).waitFor();
    const rows = await listed();
    if (rows !== count) wrong.push(`${what}: ${count}, list ${rows}`);
  }
  check(`each of the ${steps.length} recommendations opens a list with that many records`, !wrong.length, wrong);

  // Figures: a number that counts records opens a list of the same length.
  await opens(`/admin?from=2020-01-01&to=${new Date(Date.now() + 86400_000).toISOString().slice(0, 10)}`);
  const figures = await p
    .locator(".ring a, .stats a")
    .evaluateAll((all) =>
      all.map((a) => ({ text: (a as HTMLElement).innerText.replace(/\s+/g, " "), href: a.getAttribute("href")! })),
    );
  const off: string[] = [];
  for (const { text, href } of figures) {
    if (!(await opens(href))) off.push(`${text}: ${href} does not open`);
    const n = Number(text.match(/(?:^|\s)(\d+)(?:\s|$)/)?.[1] ?? NaN),
      counted =
        /\/admin\/(orders|shipments|bills|purchase-orders|returns|inventory\?)/.test(href) && !text.includes("$");
    if (counted && n < 50 && !/units/.test(text)) {
      const rows = await listed();
      if (rows !== n) off.push(`${text}: list ${rows}`);
    }
  }
  check(`each of the ${figures.length} figures opens its own list`, !off.length, off);

  await home();
  const quick = await p
    .getByRole("navigation", { name: "Quick actions" })
    .getByRole("link")
    .evaluateAll((all) => all.map((a) => [a.textContent!, a.getAttribute("href")!] as const));
  const dead: string[] = [];
  for (const [label, href] of quick) if (!(await opens(href))) dead.push(label);
  check(`the ${quick.length} quick actions open`, quick.length === 9 && !dead.length, dead);

  await home();
  await p.getByRole("navigation", { name: "Dates" }).getByRole("link", { name: "Last 7 days" }).click();
  await p.waitForURL(/from=/);
  await p.getByRole("heading", { level: 2, name: "Last 7 days" }).waitFor();
  check("the dates can be changed", true);

  // The panel on one record of each kind, and that whatever it offers leads somewhere.
  const bad: string[] = [];
  for (const list of ["products", "suppliers", "purchase-orders", "shipments", "bills", "orders"]) {
    await opens(`/admin/${list}`);
    const links = await p
      .locator(`main table a[href^="/admin/${list}/"]`)
      .evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute("href")!))].slice(0, 4));
    if (!links.length) bad.push(`${list}: no record`);
    for (const record of links) {
      await opens(record);
      const panel = p.getByRole("region", { name: "What's next" });
      if (!(await panel.isVisible())) {
        bad.push(`${record}: no panel`);
        continue;
      }
      for (const href of await panel.getByRole("link").evaluateAll((all) => all.map((a) => a.getAttribute("href")!))) {
        if (href.startsWith("/api/")) continue;
        if (!(await opens(href))) bad.push(`${record}: ${href} does not open`);
        const at = href.split("#")[1];
        if (at && !(await p.locator(`[id="${at}"]`).count())) bad.push(`${record}: no part "${at}"`);
      }
    }
  }
  check("every record says what is next, and it leads somewhere", !bad.length, bad);
}
