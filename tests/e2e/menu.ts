import type { Page } from "playwright";
/** Opens "More actions" when the button with these words is inside it, and closes it when it is not. */
export const reveal = async (p: Page, label: string) => {
  const words = { hasText: new RegExp(`^${label.replace(/[?]/g, "\\$&")}$`) };
  await p.locator("summary, form button, form h2, form h3", words).first().waitFor({ state: "attached" });
  const holds = { has: p.locator("div summary, div button", words) },
    open = p.locator("details.menu[open]").filter({ hasNot: holds.has }),
    closed = p.locator("details.menu:not([open])").filter(holds);
  for (const menu of [open, closed]) if (await menu.count()) await menu.first().locator("summary").first().click();
};
