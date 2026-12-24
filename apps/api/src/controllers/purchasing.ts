import { z } from "zod";
import { route } from "@/middleware/router";
import * as bills from "@/services/bills";
import * as costing from "@/services/costing";
import { purchaseOrderPdf } from "@/services/documents";
import * as orders from "@/services/purchase-orders";
import { receive } from "@/services/receiving";
import * as shipments from "@/services/shipments";
import * as v from "@/validators/purchasing";
import { pdf } from "./respond";

const f = { flush: true };
const note = z.object({ note: z.string().trim().min(1, "Enter the reason.").max(1000) });
const list = [
  route("POST", "/purchase-orders", ["procurement"], "Create a draft purchase order.", v.purchaseOrder, (c) =>
    orders.create(c.actor, c.body),
  ),
  route("PUT", "/purchase-orders/:id", ["procurement"], "Edit a draft purchase order.", v.purchaseOrder, (c) =>
    orders.edit(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/purchase-orders/:id/status",
    ["procurement"],
    "Approve, send, reopen, cancel or close.",
    v.poMove,
    (c) => orders.staffMove(c.actor, c.params.id!, c.body.status, c.body.note),
    f,
  ),
  route(
    "POST",
    "/purchase-orders/:id/response",
    "signed_in",
    "Supplier side: accept, reject, start procurement, ready to ship.",
    v.poSupplierMove,
    (c) => orders.supplierMove(c.actor, c.params.id!, c.body.status, c.body.note),
  ),
  route("POST", "/purchase-orders/:id/milestones", "signed_in", "Add procurement progress.", v.milestone, (c) =>
    orders.milestone(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/purchase-orders/:id/cancel-remaining",
    ["procurement"],
    "Accept that the unshipped rest will not come.",
    note,
    (c) => orders.cancelRemaining(c.actor, c.params.id!, c.body.note),
  ),
  route(
    "GET",
    "/purchase-orders/:id/pdf",
    "signed_in",
    "Download the purchase order as PDF.",
    null,
    async (c) => pdf(await purchaseOrderPdf(c.actor, c.params.id!)),
    { file: true },
  ),
  route("POST", "/shipments", "signed_in", "Create a shipment from one or more ready orders.", v.shipment, (c) =>
    shipments.create(c.actor, c.body),
  ),
  route("PUT", "/shipments/:id", "signed_in", "Update shipment details or report a problem.", v.shipmentEdit, (c) =>
    shipments.edit(c.actor, c.params.id!, c.body),
  ),
  route("POST", "/shipments/:id/status", "signed_in", "Move a shipment along.", v.shipmentMove, (c) =>
    shipments.move(c.actor, c.params.id!, c.body.status, c.body.note),
  ),
  route(
    "POST",
    "/shipments/:id/compliance",
    ["procurement"],
    "Record the import compliance review.",
    v.compliance,
    (c) => shipments.reviewCompliance(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/shipments/:id/costs",
    "signed_in",
    "Add freight, customs or another cost.",
    v.cost,
    (c) => shipments.addCost(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "DELETE",
    "/shipment-costs/:id",
    ["procurement", "finance"],
    "Remove a cost. Books gets a reversing event.",
    null,
    (c) => shipments.voidCost(c.actor, c.params.id!),
    f,
  ),
  route(
    "POST",
    "/shipments/:id/receipts",
    ["warehouse"],
    "Post counted goods. Only accepted units become stock.",
    v.receipt,
    (c) => receive(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/shipments/:id/landed-cost",
    ["finance", "procurement"],
    "Estimate or finalize landed cost.",
    v.landed,
    (c) => costing.runLandedCost(c.actor, c.params.id!, c.body),
    f,
  ),
  route("POST", "/supplier-bills", "signed_in", "Submit a supplier bill. Matching starts by itself.", v.bill, (c) =>
    bills.submit(c.actor, c.body),
  ),
  route("POST", "/supplier-bills/:id/match", ["finance", "procurement"], "Run the three-way match now.", null, (c) =>
    bills.rematch(c.actor, c.params.id!),
  ),
  route(
    "POST",
    "/supplier-bills/:id/approve",
    ["finance"],
    "Approve a matched bill for payment.",
    null,
    (c) => bills.approve(c.actor, c.params.id!),
    f,
  ),
  route("POST", "/supplier-bills/:id/reject", ["finance"], "Reject a bill.", note, (c) =>
    bills.reject(c.actor, c.params.id!, c.body.note),
  ),
  route(
    "POST",
    "/supplier-bills/:id/credits",
    ["finance", "procurement"],
    "Add a supplier credit note for approval.",
    v.credit,
    (c) => bills.addCredit(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/match-exceptions/:id/resolution",
    ["finance"],
    "Resolve a difference with a credit or a written acceptance.",
    v.resolution,
    (c) => bills.resolve(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/supplier-credits/:id/decision",
    ["finance"],
    "Approve or void a credit note.",
    z.object({ approve: z.boolean() }),
    (c) => bills.decideCredit(c.actor, c.params.id!, c.body.approve),
    f,
  ),
  route(
    "POST",
    "/supplier-payments",
    ["finance"],
    "Record a payment you already made. This never moves money.",
    v.payment,
    (c) => bills.recordPayment(c.actor, c.body),
    f,
  ),
  route(
    "POST",
    "/supplier-returns",
    ["warehouse", "procurement"],
    "Return damaged or rejected units to the supplier.",
    v.supplierReturn,
    (c) => bills.createReturn(c.actor, c.body),
  ),
  route(
    "POST",
    "/supplier-returns/:id/status",
    ["warehouse", "procurement"],
    "Move a supplier return along.",
    v.supplierReturnMove,
    (c) => bills.moveReturn(c.actor, c.params.id!, c.body.status, c.body.tracking_number),
  ),
];
export default list;
