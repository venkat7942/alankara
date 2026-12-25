import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "@/config/env";
import { shop } from "@alankara/shared/dto/responses";
import { route } from "@/middleware/router";
import * as admin from "@/services/admin";
import * as jobs from "@/services/jobs";
import * as shopify from "@/services/shopify";
import { AppError } from "@/utilities/errors";
import * as v from "@/validators/admin";
import { email } from "@/validators/fields";

function scheduler(request: Request) {
  const secret = env().CRON_SECRET;
  if (!secret) throw new AppError(503, "not_connected", "CRON_SECRET is not set.");
  const given = Buffer.from(request.headers.get("authorization") ?? ""),
    wanted = Buffer.from(`Bearer ${secret}`);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted))
    throw new AppError(401, "signed_out", "The scheduler key is wrong.");
}
/** What a job counted, or why it did not run. */
const job = z.looseObject({ job: z.string() });
const queue = z.enum(["outbox", "financial_events", "webhook_inbox"]);
const list = [
  route("GET", "/health", "public", "Is the service up.", null, async () => ({ ok: true })),
  route("PUT", "/settings/rules", [], "Change some of the business rules.", v.rules, (c) =>
    admin.saveBusiness(c.actor, c.body),
  ),
  route("PUT", "/settings/business", [], "Business profile and rules.", v.business, (c) =>
    admin.saveBusiness(c.actor, c.body),
  ),
  route(
    "POST",
    "/settings/exchange-rates",
    ["finance", "procurement"],
    "Set a day's exchange rate.",
    v.exchangeRate,
    (c) => admin.saveRate(c.actor, c.body),
  ),
  route("POST", "/settings/currencies", ["finance"], "Add a currency.", v.newCurrency, (c) =>
    admin.saveCurrency(c.actor, c.body),
  ),
  route("POST", "/settings/warehouses", ["warehouse"], "Add a warehouse.", v.warehouse, (c) =>
    admin.saveWarehouse(c.actor, c.body),
  ),
  route("POST", "/settings/bins", ["warehouse"], "Add a rack and bin.", v.bin, (c) => admin.saveBin(c.actor, c.body)),
  route(
    "POST",
    "/staff",
    [],
    "Invite a person and give roles.",
    v.staffInvite,
    (c) => admin.inviteStaff(c.actor, c.body),
    { flush: true, response: z.object({ user_id: z.string(), password_link: z.string() }) },
  ),
  route("PUT", "/staff/:id", [], "Change roles or access.", v.staffChange, (c) =>
    admin.changeStaff(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/password-resets",
    "public",
    "Email a link to choose a new password.",
    z.object({ email }),
    (c) => admin.forgotPassword(c.body.email),
    { flush: true },
  ),
  route(
    "GET",
    "/integrations/shopify/check",
    ["sales"],
    "Test the Shopify connection and list its locations.",
    null,
    (c) => shopify.check(c.actor),
    { response: shop },
  ),
  route(
    "POST",
    "/integrations/shopify/locations",
    ["sales"],
    "Link a warehouse to a Shopify location.",
    v.location,
    (c) => shopify.mapLocation(c.actor, c.body),
  ),
  route(
    "POST",
    "/integrations/shopify/webhooks",
    ["sales"],
    "Register this address for Shopify messages.",
    null,
    (c) => shopify.registerWebhooks(c.actor),
    { response: z.object({ added: z.array(z.string()) }) },
  ),
  route(
    "POST",
    "/integrations/jobs",
    ["sales", "finance"],
    "Run one sync job now.",
    z.object({ job: z.enum(jobs.JOB_NAMES) }),
    (c) => jobs.runByHand(c.actor, c.body.job),
    { response: job },
  ),
  route(
    "POST",
    "/integrations/retry",
    ["sales", "finance"],
    "Queue failed items again.",
    z.object({ queue, id: z.uuid().nullish() }),
    (c) => jobs.retry(c.actor, c.body.queue, c.body.id ?? null),
    { flush: true },
  ),
  route(
    "POST",
    "/webhooks/shopify",
    "public",
    "Receives Shopify messages. Needs a valid Shopify signature.",
    null,
    async (c) =>
      Response.json(await shopify.acceptWebhook(Buffer.from(await c.request.arrayBuffer()), c.request.headers)),
    { flush: true },
  ),
  route(
    "GET",
    "/jobs/frequent",
    "public",
    "Scheduler: send queued work. Needs the scheduler key.",
    null,
    async (c) => {
      scheduler(c.request);
      return jobs.runScheduled(["webhooks", "shopify", "books", "email", "expire_holds"]);
    },
    { response: z.array(job) },
  ),
  route(
    "GET",
    "/jobs/daily",
    "public",
    "Scheduler: compare both sides and import payouts. Needs the scheduler key.",
    null,
    async (c) => {
      scheduler(c.request);
      return jobs.runScheduled([
        "orders",
        "inventory",
        "payouts",
        "webhooks",
        "shopify",
        "books_reconcile",
        "books",
        "email",
        "expire_holds",
      ]);
    },
    { response: z.array(job) },
  ),
];
export default list;
