/**
 * Browser test of the built app: supplier invitation to payment record, then a Shopify order to delivery.
 * At the same time a second copy without Shopify, a practice shop, is used from new product to delivered website order,
 * and at the end every button of it is pressed.
 * Shopify, Books, email, sign-in and storage are played by tests/support/providers.ts.
 * Needs: npm run build is done by this script. TEST_DATABASE_URL points at a Postgres server where databases can be created.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { chromium, type Page } from "playwright";
import { freshDatabase } from "../../apps/api/tests/support/database";
import { Providers, SECRET, SHOP } from "../../apps/api/tests/support/providers";
import { buying } from "./buying";
import { buttons } from "./buttons";
import { catalog } from "./catalog";
import { assistant } from "./assistant";
import { guided } from "./guided";
import { guiding } from "./guiding";
import { interactions } from "./interactions";
import { readiness } from "./readiness";
import { reveal } from "./menu";
import { purchasing } from "./purchasing";
import { website } from "./website";

const PORT = 3210,
  APP = `http://localhost:${PORT}`,
  API = `http://localhost:${PORT + 2}`,
  // The practice shop.
  APP2 = `http://localhost:${PORT + 3}`,
  API2 = `http://localhost:${PORT + 4}`,
  // The practice shop once more, without a key for the AI service.
  APP3 = `http://localhost:${PORT + 5}`,
  API3 = `http://localhost:${PORT + 6}`,
  OUT = "test-results";
mkdirSync(OUT, { recursive: true });
const [url, url2] = await Promise.all([freshDatabase("alankara_e2e"), freshDatabase("alankara_e2e_shop")]),
  providers = await new Providers().start(3211),
  sql = postgres(url, { max: 3, onnotice: () => {} }),
  sql2 = postgres(url2, { max: 1, onnotice: () => {} });
providers.createUserHook = async (id, email) => {
  await sql`insert into auth.users (id, email) values (${id}, ${email})`;
};
const shared = {
  ...process.env,
  NODE_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: providers.url,
  API_URL: API,
  NO_PROXY: "localhost,127.0.0.1",
  NODE_USE_ENV_PROXY: "",
};
/** The screens get no secret here either, so a check fails if they ever need one. */
const ENV = {
  web: { ...shared, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" },
  api: {
    ...shared,
    DATABASE_URL: url,
    SUPABASE_SECRET_KEY: "sb_secret_test_key",
    APP_URL: APP,
    SHOPIFY_SHOP: SHOP,
    SHOPIFY_CLIENT_ID: "id",
    SHOPIFY_CLIENT_SECRET: SECRET,
    BOOKS_EVENTS_URL: "https://books.invalid",
    BOOKS_SIGNING_SECRET: "books-secret",
    RESEND_API_KEY: "re_test",
    SHIPPO_API_TOKEN: "shippo_test",
    EMAIL_FROM: "a@b.co",
    CRON_SECRET: "cron-secret-for-tests",
    TEST_PROVIDER_URL: providers.url,
    AI_ENABLED: "true",
    AI_API_KEY: "sk-ai-test",
  },
} as unknown as Record<"web" | "api", NodeJS.ProcessEnv>;
const { SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, BOOKS_EVENTS_URL, ...noShopify } = ENV.api;
void [SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, BOOKS_EVENTS_URL];
const ENV2 = {
  web: { ...ENV.web, API_URL: API2 },
  api: { ...noShopify, DATABASE_URL: url2, API_URL: API2, APP_URL: APP2 },
};
const ENV3 = { web: { ...ENV.web, API_URL: API3 }, api: { ...ENV2.api, API_URL: API3, APP_URL: APP3, AI_API_KEY: "" } };
let log = "";
const run = (env: typeof ENV, app: "web" | "api", ...args: string[]) => {
  const p = spawn(process.execPath, ["../../node_modules/next/dist/bin/next", ...args], {
    cwd: `apps/${app}`,
    env: env[app],
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout.on("data", (d) => (log += d));
  p.stderr.on("data", (d) => (log += d));
  return p;
};
if (!process.argv.includes("--no-build")) {
  const build = async (app: "web" | "api") => {
    const [code] = await once(run(ENV, app, "build"), "exit");
    if (code) throw new Error(`The ${app} app did not build:\n${log}`);
  };
  await Promise.all([build("web"), build("api")]);
  console.log("Both apps are built.");
}
const start = (env: typeof ENV, app: "web" | "api", port: number) => run(env, app, "start", "-p", String(port)),
  servers = {
    api: start(ENV, "api", PORT + 2),
    web: start(ENV, "web", PORT),
    api2: start(ENV2, "api", PORT + 4),
    web2: start(ENV2, "web", PORT + 3),
    api3: start(ENV3, "api", PORT + 6),
    web3: start(ENV3, "web", PORT + 5),
  };
for (const address of [
  `${API}/api/v1/health`,
  `${APP}/login`,
  `${API2}/api/v1/health`,
  `${APP2}/login`,
  `${API3}/api/v1/health`,
  `${APP3}/login`,
])
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(address)
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await new Promise((r) => setTimeout(r, 500));
  }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const problems: string[] = [];
let passed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) {
    passed++;
    console.log(`ok    ${name}`);
  } else {
    problems.push(name);
    console.log(`FAIL  ${name}`, got ?? "");
  }
};
let apiStopped = false;
const seen: string[] = [];
const open = async (width: number, height: number) => {
  const page = await (await browser.newContext({ viewport: { width, height }, acceptDownloads: true })).newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (e) => apiStopped || problems.push(`${page.url()}: ${e.message}`));
  page.on("request", (r) => seen.push(r.url()));
  page.on("console", (m) => {
    if (apiStopped) return;
    if (m.type() === "error" && !/status of (401|403|404|409|422)/.test(m.text()))
      problems.push(`${page.url()}: ${m.text()}`);
  });
  page.on("dialog", (d) => {
    problems.push(`${page.url()}: browser popup "${d.message()}"`);
    return d.accept();
  });
  return page;
};
const go = async (p: Page, path: string, shot?: string) => {
  await p.goto(APP + path);
  if (shot) {
    await p.waitForTimeout(250);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) problems.push(`${path} is ${over}px too wide at ${p.viewportSize()!.width}px`);
    await p.screenshot({ path: `${OUT}/${shot}.png`, fullPage: true });
  }
};
/** Opens a form by its button, fills it by label and sends it. */
const form = async (p: Page, label: string, values: Record<string, string | boolean> = {}, submit?: string) => {
  await reveal(p, label);
  await p
    .locator("summary, form button, form h2")
    .filter({ hasText: new RegExp(`^${label.replace(/[?]/g, "\\$&")}$`) })
    .first()
    .waitFor();
  const f = p
      .locator("form")
      .filter({ has: p.locator("summary", { hasText: new RegExp(`^${label}$`) }) })
      .first(),
    isPanel = await f.count(),
    box = isPanel
      ? f
      : p
          .locator("form")
          .filter({ has: p.getByRole(submit ? "button" : "button", { name: submit ?? label, exact: true }) })
          .first();
  if (isPanel) await f.locator("summary").click();
  for (const [k, v] of Object.entries(values)) {
    const c = box.getByLabel(new RegExp(`^${k.replace(/[()$.,%]/g, "\\$&")}`)).first();
    if (typeof v === "boolean") await c.setChecked(v);
    else if ((await c.evaluate((e) => e.tagName)) === "SELECT")
      await c.selectOption((await c.locator("option", { hasText: v }).first().getAttribute("value"))!);
    else await c.fill(v);
  }
  const [res] = await Promise.all([
    p.waitForResponse((r) => r.url().includes("/api/v1/") && r.request().method() !== "GET"),
    box
      .locator("button:not([type=button])")
      .last()
      .click()
      .then(async () => {
        const yes = p.locator("dialog.confirm .btn").last();
        if (await yes.isVisible()) await yes.click();
      }),
  ]);
  if (!res.ok()) throw new Error(`${label}: ${res.status()} ${await res.text()}`);
  await p.waitForTimeout(350);
  await p.waitForLoadState("networkidle");
  return (await res.json()).data;
};
const login = async (p: Page, email: string, password: string, app = APP) => {
  await p.goto(`${app}/login`);
  await p.getByLabel("Email").first().fill(email);
  await p.getByLabel("Password").fill(password);
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForURL(/\/(admin|supplier)$/);
};
const upload = async (p: Page, kind: string | null, name: string, type: string, body: Buffer) => {
  if (kind) await p.getByLabel("Document type").selectOption({ label: kind });
  const done = p.waitForResponse((r) => r.url().endsWith("/complete"));
  await p.locator("input[type=file]").first().setInputFiles({ name, mimeType: type, buffer: body });
  const r = await done;
  if (!r.ok()) throw new Error(`upload ${name}: ${await r.text()}`);
  await p.waitForLoadState("networkidle");
};
/** The practice shop: one product from its first step to a delivered order. */
const shop = async () => {
  const p = await open(1280, 900),
    email = "shop@alankara.test";
  try {
    const [u] = await sql2`insert into auth.users (email) values (${email}) returning id`;
    await sql2`insert into profiles (user_id, email, full_name) values (${u!.id}, ${email}, 'Venkat')`;
    await sql2`insert into staff_roles (user_id, role) values (${u!.id}, 'admin')`;
    await sql2`update businesses set is_demo = true`;
    const [w] =
      await sql2`insert into warehouses (code, name, address, is_default) values ('PHX', 'Phoenix', ${sql2.json({ line1: "1 Main St", city: "Phoenix", state: "AZ", postal_code: "85001", country: "US" })}, true) returning id`;
    await sql2`insert into bins (warehouse_id, code) values (${w!.id}, 'MAIN')`;
    await sql2`insert into exchange_rates (currency, rate_date, usd_per_unit) values ('INR', '2026-01-01', 0.012)`;
    providers.users.set(email, { id: u!.id, email, password: "owner-password-1" });
    await login(p, email, "owner-password-1", APP2);
    // Before anything is on sale and before a home page is published, the website still has a face.
    await p.goto(APP2);
    check("the empty website says so", await p.getByText(/first pieces are being added/).isVisible());
    await p.screenshot({ path: `${OUT}/a-home-empty.png`, fullPage: true });
    await catalog(p, APP2, check);
    await p.goto(APP2);
    check("without a published home page the newest goods are shown", (await p.locator(".s-card").count()) > 0);
    check(
      "every picture of it loads",
      await p.locator(".s-hero img, .s-story img").evaluateAll(async (all) => {
        await Promise.all((all as HTMLImageElement[]).map((i) => ((i.loading = "eager"), i.decode())));
        return all.length === 2;
      }),
    );
    await p.screenshot({ path: `${OUT}/a-home-shop.png`, fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("the home page fits a phone", over <= 0, over);
    await p.screenshot({ path: `${OUT}/m-home-shop.png`, fullPage: true });
    await p.setViewportSize({ width: 1280, height: 900 });
    await Promise.all([
      website(p, APP2, check),
      buying(await p.context().newPage(), APP2, check),
      purchasing(await p.context().newPage(), APP2, check),
    ]);
    await guiding(p, APP2, check);
    await assistant(p, APP2, check, (replies) => (providers.ai.script = replies));
    // Its own window: a sign-in belongs to one address.
    const g = await open(1280, 900);
    await login(g, email, "owner-password-1", APP3);
    await guided(g, APP3, check, (name) => g.screenshot({ path: `${OUT}/${name}.png` }));
    await g.context().close();
    await interactions(p, APP2, check);
    await readiness(p, APP2, check);
    await buttons(p, APP2, check);
  } catch (e) {
    problems.push(`Practice shop: ${(e as Error).stack}`);
    await p.screenshot({ path: `${OUT}/error-shop.png`, fullPage: true });
  }
};
const shopDone = shop();
const a = await open(1360, 900),
  s = await open(390, 844);
try {
  const [boss] = await sql`insert into auth.users (email) values ('owner@alankara.test') returning id`;
  await sql`insert into profiles (user_id, email, full_name) values (${boss!.id}, 'owner@alankara.test', 'Venkat')`;
  await sql`insert into staff_roles (user_id, role) values (${boss!.id}, 'admin')`;
  providers.users.set("owner@alankara.test", {
    id: boss!.id,
    email: "owner@alankara.test",
    password: "owner-password-1",
  });
  await go(a, "/admin");
  check("signed-out visitors land on sign-in", a.url().endsWith("/login"));
  check(
    "the API refuses signed-out changes",
    (
      await fetch(`${APP}/api/v1/products`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
    ).status === 401,
  );
  await login(a, "owner@alankara.test", "owner-password-1");
  await go(a, "/admin/settings/warehouses");
  await form(a, "Add warehouse", {
    Name: "Phoenix warehouse",
    "Short code": "PHX",
    Address: "1 Main St",
    City: "Phoenix",
    State: "AZ",
    "Postal code": "85001",
  });
  await a.getByRole("link", { name: "Business", exact: true }).click();
  await a.waitForURL(/settings$/);
  await form(a, "Set a rate", { Date: "2026-01-01", "USD for one unit": "0.012" });
  await form(a, "Edit business profile", { "Legal name, shown on invoices": "Alankara LLC" }, "Save profile");
  await a.locator("summary", { hasText: "Edit business profile" }).click();
  check(
    "an edit form shows the new value after saving",
    (await a.getByLabel("Legal name, shown on invoices").inputValue()) === "Alankara LLC",
  );
  await a.locator("summary", { hasText: "Set a rate" }).click();
  await a.getByLabel("USD for one unit").fill("0,012");
  await a.getByRole("button", { name: "Save rate" }).click();
  await a.getByText("Enter a rate like 0.0119.").waitFor();
  check(
    "a wrong value is explained at its field, which gets the focus",
    await a
      .getByLabel("USD for one unit")
      .evaluate(
        (e) =>
          e === document.activeElement &&
          e.getAttribute("aria-invalid") === "true" &&
          document.getElementById(e.getAttribute("aria-describedby")!)?.textContent === "Enter a rate like 0.0119.",
      ),
  );
  await a.screenshot({ path: `${OUT}/a-field-error.png` });
  await go(a, "/admin/settings/rules");
  const tolerance = a.getByLabel("Bill quantity tolerance, %");
  await tolerance.fill("900");
  await a.getByRole("button", { name: "Save purchasing" }).click();
  await a.locator('[aria-invalid="true"]').first().waitFor();
  check(
    "a value the server refuses is marked at its field too",
    await tolerance.evaluate((e) => e === document.activeElement && e.getAttribute("aria-invalid") === "true"),
  );
  check("settings saved", (await sql`select legal_name from businesses`)[0]!.legal_name === "Alankara LLC");
  await go(a, "/admin/suppliers");
  const invited = await form(
    a,
    "Invite a supplier",
    { "Business name": "Hyderabad Handicrafts", "Contact person": "Ravi", Email: "ravi@supplier.test" },
    "Send invitation",
  );
  await a.waitForTimeout(800);
  check(
    "invitation email was sent with the link",
    providers.emails.some((e) => e.to[0] === "ravi@supplier.test" && e.html.includes("/supplier/register?token=")),
  );
  await s.goto(invited.invitation_link);
  await s.screenshot({ path: `${OUT}/m-register.png`, fullPage: true });
  await s.getByLabel("Phone").fill("+91 40 5550100");
  await s.getByLabel(/Choose a password/).fill("supplier-pass-1");
  await s.getByRole("button", { name: "Register" }).click();
  await s.waitForURL(/login\?ready=1/);
  await login(s, "ravi@supplier.test", "supplier-pass-1");
  await go(s, "/supplier", "m-supplier-home");
  await go(s, "/admin");
  check("a supplier cannot open the admin area", s.url().endsWith("/supplier"));
  const [sup] = await sql`select id from suppliers`;
  await go(a, `/admin/suppliers/${sup!.id}`);
  await form(a, "Approve supplier");
  await go(s, "/supplier/products");
  await form(
    s,
    "Add a product",
    {
      "Product name": "Kondapalli dancing doll",
      Category: "Handicrafts",
      "Price per unit": "350",
      "Minimum order": "20",
      "Weight in grams": "300",
      "Made by": "Kondapalli artisans",
    },
    "Save draft",
  );
  await s.waitForURL(/products\/[0-9a-f-]{36}/);
  const jpeg = Buffer.from(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
    "base64",
  );
  await upload(s, null, "doll.jpg", "image/jpeg", jpeg);
  check(
    "photo stored and listed",
    await s
      .locator(".photos img")
      .first()
      .waitFor()
      .then(
        () => true,
        () => false,
      ),
  );
  await s.route("**/api/v1/documents", (r) => (/bad/.test(r.request().postData() ?? "") ? r.abort() : r.continue()));
  await s
    .locator("input[type=file]")
    .first()
    .setInputFiles(
      ["bad-1.jpg", "good.jpg", "bad-2.jpg"].map((name) => ({ name, mimeType: "image/jpeg", buffer: jpeg })),
    );
  await s.getByText("2 files were not uploaded:").waitFor();
  check(
    "every failed upload is named",
    (await s.getByText(/^bad-1\.jpg:/).count()) === 1 && (await s.getByText(/^bad-2\.jpg:/).count()) === 1,
  );
  await s.unroute("**/api/v1/documents");
  problems.splice(0, problems.length, ...problems.filter((x) => !x.includes("net::ERR_FAILED")));
  await sql`delete from documents where filename = 'good.jpg'`;
  await s.reload();
  await form(s, "Send to Alankara");
  await s.screenshot({ path: `${OUT}/m-product.png`, fullPage: true });
  await go(a, "/admin/proposals");
  await a.getByRole("link", { name: "Kondapalli dancing doll" }).click();
  await a.waitForURL(/proposals\/[0-9a-f-]/);
  await form(a, "Write a message", { Message: "Can you do 340?", "Offer per unit in INR (optional)": "340" }, "Send");
  await s.reload();
  await form(s, "Write a message", { Message: "Yes, for 100.", "Offer per unit in INR (optional)": "340" }, "Send");
  await a.reload();
  await a.screenshot({ path: `${OUT}/a-proposal.png`, fullPage: true });
  await form(a, "Approve product", { "SKU for this product": "KON-DOLL" });
  const [v] = await sql`select id, product_id from variants`;
  await go(a, "/admin/purchase-orders/new");
  const who = a.getByRole("combobox", { name: /^Supplier/ });
  await who.selectOption((await who.locator("option", { hasText: "Hyderabad" }).getAttribute("value"))!);
  await a.getByRole("button", { name: "Next", exact: true }).click();
  const doll = a.getByRole("group", { name: "Product 1" });
  await doll
    .getByLabel("Product")
    .fill((await doll.locator('datalist option[value*="Kondapalli dancing doll"]').first().getAttribute("value"))!);
  await doll.getByText("In your catalog.").waitFor();
  await doll.getByLabel("Quantity").fill("100");
  await doll.getByLabel(/^Price for one/).fill("340");
  await a
    .getByRole("navigation", { name: /^Steps/ })
    .getByRole("button", { name: "Review" })
    .click();
  await a.getByRole("button", { name: "Make the order" }).click();
  await a.waitForURL(/purchase-orders\/[0-9a-f-]{36}/);
  const poUrl = new URL(a.url()).pathname,
    poId = poUrl.split("/").pop()!;
  check("a draft is lilac, not amber", (await a.locator(".pill").first().getAttribute("class"))!.trim() === "pill");
  await reveal(a, "Cancel order");
  await a.locator("summary", { hasText: "Cancel order" }).click();
  const cancel = a.locator("form").filter({ has: a.locator("summary", { hasText: "Cancel order" }) });
  await cancel.locator("button").click();
  await a.getByRole("dialog", { name: /^Cancel order PO-/ }).waitFor();
  await a.waitForTimeout(100);
  await a.screenshot({ path: `${OUT}/a-confirm.png` });
  await a.keyboard.press("Escape");
  await a.getByRole("dialog").waitFor({ state: "detached" });
  check(
    "cancelling asks first, Escape keeps the order and the focus returns",
    (await sql`select status from purchase_orders`)[0]!.status === "draft" &&
      (await cancel.locator("button").evaluate((e) => e === document.activeElement)),
  );
  await cancel.locator("summary").click();
  await form(a, "Approve order");
  await form(a, "Send to supplier");
  const pdf = await a.request.get(`${APP}/api/v1/purchase-orders/${poId}/pdf`);
  check("purchase order PDF", pdf.ok() && (await pdf.body()).subarray(0, 5).toString() === "%PDF-");
  writeFileSync(`${OUT}/po.pdf`, await pdf.body());
  await go(s, `/supplier/purchase-orders/${poId}`);
  await form(s, "Accept order");
  await form(s, "Add progress", { "What was done": "Carving finished", "How far along, %": "60" });
  await form(s, "Ready to ship");
  await form(s, "Send an invoice", { "Your invoice number": "HH-101", "Invoice date": "2026-02-01" }, "Send invoice");
  await s.waitForURL(/bills\/[0-9a-f-]{36}/);
  await upload(s, null, "invoice.pdf", "application/pdf", Buffer.from("%PDF-1.4 test"));
  await go(a, poUrl);
  await form(
    a,
    "Record an advance you paid",
    { "Paid on": "2026-02-02", "How it was paid": "Bank wire", "Bank reference": "UTR1" },
    "Record payment",
  );
  check(
    "30 percent advance is filled in",
    Number((await sql`select amount_minor from supplier_payments`)[0]!.amount_minor) === 1_020_000,
  );
  await go(s, `/supplier/purchase-orders/${poId}`);
  await form(
    s,
    "Create a shipment",
    { "Ships from": "Hyderabad", Carrier: "DHL", "Airway bill": "AWB-1", Cartons: "4", "Weight in grams": "32000" },
    "Create shipment",
  );
  await s.waitForURL(/shipments\/[0-9a-f-]{36}/);
  const shipId = s.url().split("/").pop()!;
  await upload(s, "Commercial invoice", "ci.pdf", "application/pdf", Buffer.from("%PDF-1"));
  await upload(s, "Packing list", "pl.pdf", "application/pdf", Buffer.from("%PDF-1"));
  await form(s, "Mark dispatched");
  await form(s, "Mark in transit");
  await s.screenshot({ path: `${OUT}/m-shipment.png`, fullPage: true });
  await go(a, `/admin/shipments/${shipId}`);
  await form(a, "Record review", { Result: "Cleared", "What was checked": "Wooden toys" });
  await form(a, "In customs");
  await form(a, "Released by customs");
  await form(a, "Mark delivered");
  await a.screenshot({ path: `${OUT}/a-receive.png`, fullPage: true });
  await form(a, "Receive and inspect", { Accepted: "95", Damaged: "5" }, "Post receipt");
  const [st] = await sql`select on_hand, available from variant_stock`;
  check("95 of 100 are sellable", st!.available === 95, st);
  await form(a, "Add a cost", { Type: "Freight", Amount: "150", Date: "2026-02-10" }, "Save cost");
  await form(a, "Add a cost", { Type: "Customs", Amount: "50", Date: "2026-02-10" }, "Save cost");
  await form(a, "Finalize landed cost");
  await go(a, `/admin/shipments/${shipId}`, "a-shipment");
  check(
    "landed cost is final",
    (await sql`select status, total_minor from landed_cost_runs where status = 'final'`).length === 1,
  );
  const [bill] = await sql`select id, status from supplier_bills`;
  check("the bill for 100 is on hold", bill!.status === "on_hold");
  await go(a, `/admin/bills/${bill!.id}`);
  await form(a, "Ask for credit", { Reason: "5 broken" }, "Create credit note");
  await form(a, "Approve credit");
  await form(a, "Approve for payment");
  await form(
    a,
    "Record a payment you made",
    { "Paid on": "2026-03-01", "How it was paid": "Bank wire", "Bank reference": "UTR2" },
    "Record payment",
  );
  await go(a, `/admin/bills/${bill!.id}`, "a-bill");
  check("the bill is paid in full", (await sql`select status from supplier_bills`)[0]!.status === "paid");
  await go(s, "/supplier/payments", "m-payments");
  check("the supplier sees both payments", (await s.locator("tbody tr").count()) === 2);
  await go(a, "/admin/pricing");
  await a.getByLabel("Price, or empty for a suggestion").fill("19.99");
  await a.route("**/pricing", async (r) => {
    const answer = await r.fetch();
    await new Promise((x) => setTimeout(x, 500));
    await r.fulfill({ response: answer });
  });
  const late = a.waitForResponse("**/api/v1/variants/*/pricing");
  await a.getByRole("button", { name: "Work it out" }).click();
  await a.getByLabel("Discount, %").fill("5");
  await late;
  await a.waitForTimeout(200);
  check("an answer to old numbers is dropped", (await a.getByText("break-even price").count()) === 0);
  await a.unroute("**/pricing");
  await a.getByLabel("Discount, %").fill("0");
  await a.getByRole("button", { name: "Work it out" }).click();
  await a.getByText("break-even price").waitFor();
  await a.screenshot({ path: `${OUT}/a-pricing.png`, fullPage: true });
  await a.getByRole("button", { name: "Set price to $19.99" }).evaluate((e) => {
    (e as HTMLButtonElement).click();
    (e as HTMLButtonElement).click();
  });
  await a.getByText("Price set to $19.99").waitFor();
  await a.waitForTimeout(300);
  check("a double click sets the price once", (await sql`select id from price_history`).length === 1);
  await go(a, `/admin/products/${v!.product_id}/edit?step=details`);
  await a.getByLabel(/^Description/).fill("Carved and painted by hand.");
  await a.getByLabel(/^Result/).selectOption("cleared");
  await a.getByRole("status").filter({ hasText: "All changes saved" }).waitFor();
  await go(a, "/admin/shopify/setup", "a-shopify-setup");
  await form(a, "Link", { Location: "Phoenix" });
  await form(a, "Turn on order messages");
  check(
    "Shopify messages point here",
    providers.webhooks.every((w) => w.uri === `${API}/api/v1/webhooks/shopify`) && providers.webhooks.length === 8,
  );
  await go(a, "/admin/shopify");
  await form(a, "Publish");
  await a.waitForTimeout(1500);
  const live = [...providers.products.values()][0];
  check(
    "published with 95 in stock and a photo",
    live?.files?.length === 1 && [...providers.available.values()][0] === 95,
    live,
  );
  await go(a, "/admin/shopify", "a-shopify");
  const order = providers.placeOrder({
      variantId: live!.variants[0].id,
      sku: "KON-DOLL",
      quantity: 2,
      unit: 1999,
      shipping: 500,
      tax: 344,
      fee: 171,
    }),
    hook = (topic: string, id?: string, secret?: string) => {
      const m = providers.webhook(topic, { id: Number(order.id.split("/").pop()) }, secret, id);
      return fetch(`${API}/api/v1/webhooks/shopify`, { method: "POST", ...m }).then((r) => r.status);
    };
  check("a forged Shopify message is refused", (await hook("orders/create", "x", "wrong")) === 401);
  check(
    "Shopify messages are accepted",
    (await Promise.all([hook("orders/create", "w1"), hook("orders/create", "w1"), hook("orders/paid", "w2")])).every(
      (x) => x === 200,
    ),
  );
  await a.waitForTimeout(2000);
  check(
    "one order, 93 free on both sides",
    (await sql`select count(*)::int as n from orders`)[0]!.n === 1 &&
      (await sql`select available from variant_stock`)[0]!.available === 93 &&
      [...providers.available.values()][0] === 93,
  );
  await go(a, "/admin/orders", "a-orders");
  await a.getByRole("link", { name: order.name }).click();
  await a.waitForURL(/orders\/[0-9a-f-]{36}/);
  const orderPath = new URL(a.url()).pathname,
    orderId = orderPath.split("/").pop()!;
  await form(a, "Start picking");
  const pick = await a.request.get(`${APP}/api/v1/orders/picking-list?id=${orderId}`);
  writeFileSync(`${OUT}/pick.pdf`, await pick.body());
  await form(a, "Picked, start packing");
  await form(a, "Pack a parcel", {}, "Parcel is packed");
  for (const [k, x] of [
    ["Weight, g", "700"],
    ["Length, cm", "20"],
    ["Width, cm", "15"],
    ["Height, cm", "10"],
  ] as const)
    await a.getByLabel(k).fill(x);
  await a.getByRole("button", { name: "Get label prices" }).click();
  await a
    .getByRole("button", { name: /^Buy for/ })
    .first()
    .waitFor();
  await a.getByLabel("Weight, g").fill("7000");
  check(
    "old label prices go away when the weight changes",
    (await a.getByRole("button", { name: /^Buy for/ }).count()) === 0,
  );
  await form(
    a,
    "Ship this parcel",
    {
      Carrier: "USPS",
      "Tracking number": "94001",
      "Tracking link (optional)": "https://tools.usps.com/x",
      "What the label cost, USD": "5",
    },
    "Mark as shipped",
  );
  await a.waitForTimeout(1500);
  check("Shopify has the tracking number", order.fulfillments[0]?.trackingInfo[0].number === "94001");
  await a.reload();
  await form(a, "Mark delivered");
  await go(a, orderPath, "a-order");
  const inv = await a.request.get(`${APP}/api/v1/orders/${orderId}/invoice`);
  check("customer invoice PDF", inv.ok());
  writeFileSync(`${OUT}/invoice.pdf`, await inv.body());
  const csv = await (await a.request.get(`${APP}/api/v1/orders/export`)).text();
  check("orders CSV", csv.includes("94001") && csv.includes("Phoenix"));
  await form(a, "Open a return", { Reason: "Changed mind", Quantity: "1" }, "Save return");
  await form(a, "Approve return");
  await form(a, "It arrived");
  await form(a, "Inspect", {}, "Save inspection");
  await form(a, "Refund", { "Amount, up to $48.42": "19.99" }, "Refund through Shopify");
  await a.waitForTimeout(1500);
  check("refund confirmed by Shopify", (await sql`select status from refunds`)[0]!.status === "completed");
  check("the scheduler needs its key", (await fetch(`${API}/api/v1/jobs/frequent`)).status === 401);
  const run = await fetch(`${API}/api/v1/jobs/daily`, { headers: { authorization: "Bearer cron-secret-for-tests" } });
  check("the scheduler runs", run.ok);
  const waiting = await sql`select type, status, error_history from financial_events where status <> 'delivered'`;
  check("Books confirmed every event", waiting.length === 0, waiting);
  const dead = await sql`select type, status, error_history from outbox where status <> 'delivered'`;
  check("nothing is stuck", dead.length === 0, JSON.stringify(dead));
  await sql`insert into outbox (destination, type, idempotency_key, status) values ('shopify', 'product.publish', 'e2e-failed', 'dead')`;
  await go(a, "/admin");
  const tile = async (name: RegExp) => {
    const t = a.getByRole("link", { name });
    return `${await t.locator("b").textContent()} ${await t.getAttribute("href")}`;
  };
  check(
    "each failure tile opens the page that shows it",
    (await tile(/Shopify or email failures/)) === "1 /admin/shopify/messages" &&
      (await tile(/Books failures/)) === "0 /admin/books?status=problem",
  );
  await sql`delete from outbox where idempotency_key = 'e2e-failed'`;
  for (const [path, shot] of [
    ["/admin", "a-home"],
    ["/admin/reports", "a-reports"],
    ["/admin/books", "a-books"],
    ["/admin/inventory", "a-inventory"],
    ["/admin/inventory?low=moves", "a-moves"],
    ["/admin/audit", "a-audit"],
    ["/admin/settings", "a-settings"],
    ["/admin/settings/connections", "a-connections"],
    ["/admin/shopify/messages", "a-shopify-messages"],
    ["/admin/logistics/delivered", "a-logistics"],
    ["/admin/products", "a-products"],
    ["/admin/suppliers", "a-suppliers"],
    [`/admin/suppliers/${sup!.id}`, "a-supplier"],
    [poUrl, "a-po"],
    ["/admin/returns", "a-returns"],
    ["/admin/sourcing", "a-sourcing"],
    ["/admin/customers", "a-customers"],
    ["/admin/payments", "a-payments"],
    ["/admin/proposals?status=approved", "a-proposals"],
    [`/admin/products/${v!.product_id}`, "a-product"],
  ] as const)
    await go(a, path, shot);
  check("Logistics lists the delivered parcel", (await a.request.get(`${APP}/admin/logistics/delivered`)).ok());
  await go(a, "/admin/logistics");
  const menu = a.getByRole("navigation", { name: "Main" }),
    open = (name: string) => a.getByRole("navigation", { name }).locator("[aria-current]").textContent();
  check("the menu has 8 modules", (await menu.getByRole("link").count()) === 8);
  check("Logistics opens at its first step", (await open("Logistics")) === "Book");
  await menu.getByRole("link", { name: "Suppliers" }).click();
  await a.getByRole("link", { name: "Bills and payments" }).click();
  await a.getByRole("link", { name: "Payments", exact: true }).click();
  await a.waitForURL(/admin\/payments$/);
  check(
    "a page shows its module, tab and part",
    (await open("Main")) === "Suppliers" &&
      (await open("Suppliers")) === "Bills and payments" &&
      (await open("Bills and payments")) === "Payments",
  );
  await go(a, "/admin/shopify?queue=all");
  check("an old Shopify address opens Messages", a.url().endsWith("/admin/shopify/messages?queue=all"));
  await go(a, "/admin/api-clients");
  const made = await form(
    a,
    "Add a client",
    { "Name of the system": "ServiceNow", Sales: true, "orders:read": true },
    "Make the key",
  );
  check("a new API key is shown to the administrator", await a.getByText(made.key).isVisible());
  await go(a, "/admin/api-clients", "a-api-clients");
  check("the key is not shown again", !(await a.content()).includes(made.key));
  const withKey = (path: string) => fetch(`${API}/api/v1${path}`, { headers: { authorization: `Bearer ${made.key}` } });
  const listed = await withKey("/orders");
  check("another system lists orders with its key", (await listed.json()).data.rows.length === 1);
  check("the key does nothing outside its scope", (await withKey("/products")).status === 403);
  await form(a, "Turn off");
  check("a client that is turned off is refused", (await withKey("/orders")).status === 401);
  await a.goto(`${APP}/admin/api-docs`);
  await a.locator("#operations-tag-orders").click();
  await a.getByText("List customer orders.").first().waitFor();
  await a.screenshot({ path: `${OUT}/a-api-docs.png` });
  check("the API reference opens", true);
  await go(s, `/supplier/purchase-orders/${poId}`, "m-po");
  await s.locator("button", { hasText: "Sign out" }).click();
  await s.waitForURL(/login/);
  await login(s, "owner@alankara.test", "owner-password-1");
  for (const [path, shot] of [
    ["/admin", "m-admin"],
    [orderPath, "m-order"],
    ["/admin/inventory", "m-inventory"],
    ["/admin/payments", "m-payments"],
    ["/admin/logistics/track", "m-logistics"],
    ["/admin/shopify/messages", "m-shopify"],
  ] as const)
    await go(s, path, shot);
  await a.goto(`${APP}/admin/sourcing/00000000-0000-0000-0000-000000000000`);
  check("a missing record shows a clear page", await a.getByText("This page is not here").isVisible());
  for (const path of ["jobs/daily", "webhooks/shopify"])
    check(`the screens do not pass on ${path}`, (await fetch(`${APP}/api/v1/${path}`)).status === 404);
  const foreign = await a.request.post(`${APP}/api/v1/products`, { headers: { Origin: "https://x.test" }, data: {} });
  check("a change from another site is refused", foreign.status() === 403);
  const cookies = await a.context().cookies();
  check("the API takes no cookie", (await a.request.get(`${API}/api/v1/orders`)).status() === 401);
  check(
    "page scripts cannot read the sign-in, and never call the API's address",
    !(await a.evaluate(() => document.cookie)).includes("auth-token") && !seen.some((u) => u.startsWith(API)),
  );
  // The sign-in runs out while a form is open.
  await a.goto(`${APP}/admin/settings`);
  const auth = cookies.filter((c) => /auth-token(\.\d+)?$/.test(c.name)).sort((x, y) => (x.name < y.name ? -1 : 1));
  const packed = auth.map((c) => c.value).join("");
  const session = JSON.parse(Buffer.from(packed.replace("base64-", ""), "base64url").toString());
  session.expires_at = 1;
  const old = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  await a.context().addCookies(auth.map((c, i) => ({ ...c, value: i ? "" : old })));
  await form(a, "Add a currency", { Code: "AED", Name: "Dirham" });
  const now = (await a.context().cookies()).find((c) => c.name === auth[0]!.name)!;
  check("a sign-in that ran out is renewed in the middle of a form", now.value !== old);
  apiStopped = true;
  await a.goto(`${APP}/admin/settings`);
  servers.api.kill();
  await once(servers.api, "exit");
  await a.locator("summary", { hasText: "Add a currency" }).click();
  const box = a.locator("form").filter({ has: a.locator("summary", { hasText: "Add a currency" }) });
  await box.getByLabel("Code").fill("GBP");
  await box.getByLabel("Name").fill("Pound");
  await box.locator("button:not([type=button])").last().click();
  await box.getByText("The server did not answer").waitFor();
  check("without the API a form says so and keeps its text", (await box.getByLabel("Name").inputValue()) === "Pound");
  await a.goto(`${APP}/admin/orders`);
  check(
    "without the API a page says so and can be tried again",
    await a.getByRole("button", { name: "Try again" }).isVisible(),
  );
} catch (e) {
  problems.push(String((e as Error).stack));
  await a.screenshot({ path: `${OUT}/error-admin.png`, fullPage: true });
  await s.screenshot({ path: `${OUT}/error-supplier.png`, fullPage: true });
}
await shopDone;
console.log(`\n${passed} checks passed.`);
if (problems.length) console.log("Problems:\n" + problems.join("\n"));
const errors = log.split("\n").filter((l) => l.includes('"error"') && !l.includes("fetch failed"));
if (errors.length) console.log("Server errors:\n" + errors.join("\n"));
await browser.close();
for (const x of Object.values(servers)) x.kill();
providers.stop();
await Promise.all([sql.end(), sql2.end()]);
process.exit(problems.length || errors.length ? 1 : 0);
