import { rate } from "@alankara/shared/dto/responses";
import { route } from "@/middleware/router";
import * as views from "@/repositories/views";
import { read } from "@/repositories/db";
import { requireRole } from "@/services/common";
import { csv, invoicePdf, packingSlipPdf, pickListPdf } from "@/services/documents";
import * as guest from "@/services/guest";
import * as labels from "@/services/labels";
import * as orders from "@/services/orders";
import * as v from "@/validators/admin";
import { uuid } from "@/validators/fields";
import { z } from "zod";
import { csvFile, pdf } from "./respond";

const f = { flush: true };
const TO_SHIP = ["payment_confirmed", "picking", "packing", "ready_to_ship"];
const list = [
  route(
    "POST",
    "/orders/:id/status",
    ["sales", "fulfillment"],
    "Move an order through picking and packing, or close it.",
    v.orderStep,
    (c) => orders.step(c.actor, c.params.id!, c.body.status, c.body.note),
  ),
  route(
    "POST",
    "/orders/:id/cancel",
    ["sales"],
    "Ask Shopify to cancel and refund.",
    v.note,
    (c) => orders.requestCancel(c.actor, c.params.id!, c.body.note),
    f,
  ),
  route("POST", "/orders/:id/keep", ["sales"], "Decline a customer's request to cancel.", v.note, (c) =>
    orders.keepOrder(c.actor, c.params.id!, c.body.note),
  ),
  route(
    "POST",
    "/orders/:id/link",
    ["sales", "fulfillment"],
    "Make a private link that shows this order to its customer.",
    null,
    (c) => guest.linkFor(c.actor, c.params.id!),
    { response: z.object({ url: z.string() }) },
  ),
  route(
    "POST",
    "/orders/:id/recheck",
    ["sales", "fulfillment"],
    "Match lines to products and reserve stock again.",
    null,
    (c) => orders.rematchLines(c.actor, c.params.id!),
    f,
  ),
  route("POST", "/orders/:id/parcels", ["fulfillment"], "Pack some or all units into a parcel.", v.parcel, (c) =>
    orders.pack(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/parcels/:id/rates",
    ["fulfillment"],
    "Get label prices from the shipping provider.",
    v.rates,
    (c) => labels.getRates(c.actor, c.params.id!, c.body),
    { response: z.array(rate) },
  ),
  route(
    "POST",
    "/parcels/:id/label",
    ["fulfillment"],
    "Buy a shipping label. This spends money at the shipping provider.",
    v.buyLabel,
    (c) => labels.buyLabel(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/parcels/:id/ship",
    ["fulfillment"],
    "Ship a parcel. Takes the units out of stock once.",
    v.shipping,
    (c) => orders.ship(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "PUT",
    "/parcels/:id/tracking",
    ["fulfillment"],
    "Correct tracking details.",
    v.tracking,
    (c) => orders.correctTracking(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/parcels/:id/deliver",
    ["fulfillment"],
    "Mark a parcel as delivered.",
    null,
    (c) => orders.deliver(c.actor, c.params.id!),
    f,
  ),
  route("POST", "/orders/:id/returns", ["sales", "fulfillment"], "Open a customer return.", v.customerReturn, (c) =>
    orders.requestReturn(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/returns/:id/status",
    ["sales", "fulfillment", "warehouse"],
    "Approve, reject, receive, cancel or close a return.",
    v.returnMove,
    (c) => orders.moveReturn(c.actor, c.params.id!, c.body.status),
  ),
  route(
    "POST",
    "/returns/:id/inspection",
    ["warehouse", "fulfillment"],
    "Count returned units as good or damaged.",
    v.inspection,
    (c) => orders.inspectReturn(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/returns/:id/replacement",
    ["sales"],
    "Create a free replacement order.",
    null,
    (c) => orders.replace(c.actor, c.params.id!),
    f,
  ),
  route(
    "POST",
    "/orders/:id/refunds",
    ["sales", "finance"],
    "Ask Shopify to refund. Completed only when Shopify confirms.",
    v.refund,
    (c) => orders.requestRefund(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "GET",
    "/orders/:id/invoice",
    ["sales", "fulfillment", "finance", "auditor"],
    "Download the customer invoice as PDF.",
    null,
    async (c) => pdf(await invoicePdf(c.actor, c.params.id!)),
    { file: true },
  ),
  route(
    "GET",
    "/orders/:id/parcels/:parcel_id/packing-slip",
    ["fulfillment", "sales"],
    "Download a packing slip as PDF.",
    null,
    async (c) => pdf(await packingSlipPdf(c.actor, c.params.id!, c.params.parcel_id!)),
    { file: true },
  ),
  route(
    "GET",
    "/orders/picking-list",
    ["fulfillment", "warehouse", "sales"],
    "Picking list PDF. Pass ids, or leave them out for every order in picking.",
    null,
    async (c) => {
      const ids = z.array(uuid).max(200).parse(c.query.getAll("id"));
      return pdf(
        await pickListPdf(
          c.actor,
          ids.length
            ? ids
            : (await read(c.actor, (tx) => views.orders(tx, { status: ["picking"] }))).rows.map((o) => o.id),
        ),
      );
    },
    { file: true },
  ),
  route(
    "GET",
    "/orders/export",
    ["sales", "fulfillment", "finance", "auditor"],
    "Orders as CSV. scope=to_ship for open orders only.",
    null,
    async (c) => {
      requireRole(c.actor, "sales", "fulfillment", "finance", "auditor");
      const rows: unknown[][] = [];
      for (let page = 1; page <= 200; page++) {
        const part = await read(c.actor, async (tx) => {
          const o = await views.orders(tx, { page, status: c.query.get("scope") === "to_ship" ? TO_SHIP : undefined });
          return {
            more: o.more,
            rows: await Promise.all(
              o.rows.map(async (x) => ({
                x,
                items: await views.orderLines(tx, x.id),
                parcels: await views.parcels(tx, x.id),
              })),
            ),
          };
        });
        for (const { x, items, parcels } of part.rows) {
          const a = x.shipping_address;
          rows.push([
            x.number,
            x.external_name,
            x.status,
            x.payment_status,
            x.fulfillment_status,
            x.placed_at,
            x.customer,
            a.name,
            a.phone,
            a.line1,
            a.line2,
            a.city,
            a.state,
            a.postal_code,
            a.country,
            items.map((l) => `${l.quantity - l.cancelled} x ${l.sku || l.title}`).join("; "),
            (x.total_minor / 100).toFixed(2),
            x.currency,
            parcels.map((p) => p.carrier).join("; "),
            parcels.map((p) => p.tracking_number).join("; "),
          ]);
        }
        if (!part.more) break;
      }
      return csvFile(
        "orders.csv",
        csv(
          [
            "order",
            "shopify_order",
            "status",
            "payment",
            "fulfillment",
            "placed_at",
            "customer",
            "ship_name",
            "phone",
            "line1",
            "line2",
            "city",
            "state",
            "postal_code",
            "country",
            "items",
            "total",
            "currency",
            "carrier",
            "tracking",
          ],
          rows,
        ),
      );
    },
    { file: true },
  ),
];
export default list;
