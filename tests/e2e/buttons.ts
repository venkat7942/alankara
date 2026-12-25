/**
 * T: presses every button of every page once and looks for an effect: another address, a request, a change on the page, a
 * dialog, a moved focus or a download. A button without one is dead. Every link must open. Run it last: it changes records.
 */
import type { Page } from "playwright";
import type { Check } from "./catalog";

const PAGES = [
  "",
  "/orders",
  "/customers",
  "/returns",
  "/suppliers",
  "/suppliers/new",
  "/proposals",
  "/purchase-orders",
  "/purchase-orders/new",
  "/purchase-orders/quick",
  "/sourcing",
  "/bills",
  "/payments",
  "/products",
  "/products/new",
  "/categories",
  "/collections",
  "/collections/new",
  "/pricing",
  "/inventory",
  "/shipments",
  "/shipments/new",
  "/logistics/delivered",
  "/website",
  "/website/home",
  "/website/about",
  "/website/preview",
  "/shopify",
  "/shopify/messages",
  "/shopify/setup",
  "/reports",
  "/reports/readiness",
  "/settings",
  "/settings/rules",
  "/settings/fields",
  "/settings/layouts",
  "/settings/statuses",
  "/settings/warehouses",
  "/settings/connections",
  "/settings/assistant",
  "/settings/demo",
  "/settings/fields/new?for=product",
  "/api-clients",
  "/api-docs",
  "/books",
  "/audit",
];
const RECORDS = ["products", "suppliers", "purchase-orders", "shipments", "bills", "orders", "collections"];
const SHOP = ["/", "/shop", "/collections", "/search?q=saree", "/cart", "/wishlist", "/track"];
/** Pressed in tests of their own. These would take minutes or end the session. */
const ELSEWHERE = /^(Sign out|Generate demo data|Run business simulation|Remove sample data)$/;

export async function buttons(p: Page, app: string, check: Check) {
  const dead: string[] = [],
    broken: string[] = [],
    links = new Set<string>();
  let pressed = 0;
  const pages = [...PAGES.map((x) => `/admin${x}`), ...SHOP];
  for (const r of RECORDS) {
    await p.goto(`${app}/admin/${r}`);
    const [href] = await p
      .locator(`main a[href^="/admin/${r}/"]`)
      .evaluateAll((a) => a.map((x) => x.getAttribute("href")!).filter((h) => /[0-9a-f-]{36}/.test(h)));
    if (href) pages.push(href);
    if (href && r === "products") pages.push(`${href.split("?")[0]}/edit`);
  }
  const shop = await (await p.request.get(`${app}/api/v1/site/catalog`)).json();
  if (shop.data.products[0]) pages.push(`/products/${shop.data.products[0].slug}`);
  // S: every page at the width of a phone and a tablet.
  const wide: string[] = [];
  await Promise.all(
    [390, 768].flatMap((width) =>
      [0, 1].map(async (half) => {
        const t = await p.context().newPage();
        await t.setViewportSize({ width, height: 844 });
        for (const path of pages.filter((_, n) => n % 2 === half)) {
          await t.goto(app + path);
          await t.waitForTimeout(150);
          const by = await t.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          if (by > 0) wide.push(`${path} at ${width}: ${by} too wide`);
        }
        await t.close();
      }),
    ),
  );
  check(`S: each of the ${pages.length} pages fits a phone and a tablet`, !wide.length, wide);

  const list = () => {
    const seen = new Set<string>();
    return [...document.querySelectorAll<HTMLElement>("button, summary")].flatMap((e, i) => {
      if (
        !e.checkVisibility({ visibilityProperty: true }) ||
        (e as HTMLButtonElement).disabled ||
        e.getAttribute("aria-disabled") === "true"
      )
        return [];
      const name = (e.getAttribute("aria-label") || e.innerText).trim().replace(/\s+/g, " "),
        // The same button in twenty rows is pressed once.
        kind = `${name.replace(/[\d#].*/, "")}|${e.closest("tr") ? "row" : ""}|${e.closest("form")?.className ?? ""}`;
      if (seen.has(kind)) return [];
      seen.add(kind);
      return [{ i, name }];
    });
  };
  const tab = async () => {
    const t = await p.context().newPage();
    t.setDefaultTimeout(9000);
    t.on("pageerror", (e) => broken.push(`${t.url()}: ${e.message}`));
    t.on("response", (r) => r.status() >= 500 && broken.push(`${r.status()} ${r.request().method()} ${r.url()}`));
    let asked = 0;
    t.on("request", () => asked++);
    t.on("download", () => asked++);
    t.on("filechooser", () => asked++);
    /** What an earlier press started may still move the tab, so the address is confirmed. */
    const open = async (path: string) => {
      for (let n = 0; n < 4; n++) {
        await t.goto(app + path).catch(() => undefined);
        const ready = await t
          .waitForFunction(
            (at) =>
              location.pathname === at &&
              [...document.querySelectorAll("button")].some((b) =>
                Object.keys(b).some((k) => k.startsWith("__reactProps")),
              ),
            path.split("?")[0],
            { timeout: 2500 },
          )
          .catch(() => null);
        if (ready) return t.waitForTimeout(120);
      }
    };
    /** Says what is wrong with a button, or nothing. */
    const press = async (path: string, i: number, name: string, fresh: boolean) => {
      if (fresh) await open(path);
      const b = t.locator("button, summary").nth(i),
        // Read in one go: a page that redraws can take the button away between two questions.
        text = await t.evaluate((at) => {
          const e = document.querySelectorAll<HTMLElement>("button, summary")[at];
          return e ? e.getAttribute("aria-label") || e.innerText : "";
        }, i);
      // An earlier press may have used the button up, such as the step of an order.
      if (text.trim().replace(/\s+/g, " ") !== name) return "";
      await t.evaluate(() => {
        const w = window as unknown as { did: number };
        w.did = 0;
        new MutationObserver(() => w.did++).observe(document, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        for (const e of ["invalid", "focusin", "toggle", "scroll"]) document.addEventListener(e, () => w.did++, true);
      });
      const url = t.url();
      asked = 0;
      pressed++;
      try {
        await b.click({ timeout: 4000, noWaitAfter: true });
      } catch (e) {
        return `cannot be pressed: ${(e as Error).message.split("\n")[0]}`;
      }
      for (let k = 0; k < 12; k++) {
        await t.waitForTimeout(50);
        if (asked || t.url() !== url) return "";
        // The press itself moves the focus to the button, which is one event and not an effect.
        if (await t.evaluate(() => (window as unknown as { did: number }).did > 1).catch(() => true)) return "";
      }
      return "does nothing";
    };
    return { t, open, press };
  };
  const doubt: [path: string, i: number, name: string][] = [];
  const work = async () => {
    const { t, open, press } = await tab();
    for (let path = pages.shift(); path !== undefined; path = pages.shift()) {
      await open(path);
      for (const l of await t.locator("a[href^='/']").evaluateAll((a) => a.map((x) => x.getAttribute("href")!)))
        links.add(l.split("#")[0]!);
      const found = (await t.evaluate(list)).filter((b) => !ELSEWHERE.test(b.name));
      for (const [n, { i, name }] of found.entries())
        if (await press(path, i, name, n > 0)) doubt.push([path, i, name]);
    }
    await t.close();
  };
  await Promise.all(Array.from({ length: 6 }, work));
  // Six tabs at once can make a page slow. What failed is pressed once more by itself.
  const alone = await tab();
  for (const [path, i, name] of doubt) {
    const wrong = await alone.press(path, i, name, true);
    if (wrong) dead.push(`${path}: "${name}" ${wrong}`);
  }
  await alone.t.close();
  check(`T: each of the ${pressed} buttons does something`, pressed > 100 && !dead.length, dead);
  const lost: string[] = [],
    todo = [...links];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let l = todo.pop(); l; l = todo.pop()) {
        const s = (await p.request.get(app + l).catch(() => null))?.status() ?? 0;
        if (s >= 400 || !s) lost.push(`${s} ${l}`);
      }
    }),
  );
  check(`T: each of the ${links.size} links opens`, !lost.length, lost);
  check("T: nothing broke while pressing them", !broken.length, [...new Set(broken)]);
}
