import type { Guide, GuideAction } from "@alankara/shared/dto/guide";
import type { Actor, Role } from "@alankara/shared/types/actor";
import { DUE } from "@alankara/shared/utilities/buying";
import { formatMoney } from "@alankara/shared/utilities/money";
import type { Row } from "@/repositories/base";
import type { Part } from "./payment-schedule";

/**
 * What a person can do next with a record. Plain functions of what the record is now: nothing is stored and nothing
 * is done here. The service behind each button checks the role and the state again.
 */
type Step = GuideAction & { roles: Role[] };
const step = (key: string, label: string, reason: string, href: string, ...roles: Role[]): Step => ({
  key,
  label,
  reason,
  href,
  roles,
});
type Plan = {
  type: string;
  id: string;
  status: string;
  /** Every activity in order, and whether it is done. */
  path: [activity: string, done: boolean][];
  main?: Step | false | null;
  also?: (Step | false | null | undefined)[];
  blocked?: ({ message: string; href: string } | false | null | undefined)[];
  note?: string;
};
function guide(actor: Actor, p: Plan): Guide {
  const may = (s: Step) => actor.roles.includes("admin") || s.roles.some((r) => actor.roles.includes(r)),
    show = ({ key, label, reason, href }: Step): GuideAction => ({ key, label, reason, href }),
    main = p.main && may(p.main) ? p.main : null,
    seen = new Set([main?.key]);
  return {
    recordType: p.type,
    recordId: p.id,
    currentStatus: p.status,
    completedActivities: p.path.filter(([, done]) => done).map(([a]) => a),
    pendingActivities: p.path.filter(([, done]) => !done).map(([a]) => a),
    recommendedAction: main && show(main),
    secondaryActions: (p.also ?? [])
      .filter(
        (s): s is Step =>
          Boolean(s) && may(s as Step) && !seen.has((s as Step).key) && Boolean(seen.add((s as Step).key)),
      )
      .map(show),
    blockingIssues: (p.blocked ?? []).filter((x): x is { message: string; href: string } => Boolean(x)),
    note: main
      ? ""
      : p.main
        ? `Next: ${p.main.label.toLowerCase()}. Somebody with another role does this.`
        : (p.note ?? ""),
  };
}
const list = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** True when `status` is `from` or comes after it. */
const past = (order: string[], status: string, from: string) => order.indexOf(status) >= order.indexOf(from);

type Bill = Pick<
  Row<"supplier_bills">,
  "id" | "number" | "status" | "total_minor" | "credited_minor" | "paid_minor" | "currency"
>;
type Line = Pick<Row<"po_lines">, "quantity" | "shipped" | "damaged" | "rejected" | "missing">;
type Dispute = Pick<Row<"supplier_disputes">, "status" | "quantity" | "number">;

const ORDER = [
  "draft",
  "approved",
  "sent",
  "accepted",
  "in_procurement",
  "ready_to_ship",
  "shipped",
  "partially_received",
  "received",
  "closed",
];
export function purchaseOrder(
  actor: Actor,
  p: Pick<Row<"purchase_orders">, "id" | "status" | "kind" | "currency"> & {
    lines: Line[];
    bills: Bill[];
    schedule: Part[];
    disputes: Dispute[];
    shipments: { id: string; number: string; status: string }[];
    portal: boolean;
  },
): Guide {
  const at = `/admin/purchase-orders/${p.id}`,
    m = (n: number) => formatMoney(n, p.currency),
    ended = ["cancelled", "rejected", "closed"].includes(p.status),
    is = (s: string) => p.status === s || past(ORDER, p.status, s),
    free = p.kind === "replacement",
    bills = p.bills.filter((b) => b.status !== "rejected"),
    with_ = (...s: string[]) => bills.find((b) => s.includes(b.status)),
    owed = with_("approved", "partially_paid"),
    due = p.schedule.filter((t) => t.state === "due"),
    dueMinor = owed || free ? 0 : due.reduce((n, t) => n + t.left_minor, 0),
    toShip = p.lines.reduce((n, l) => n + Math.max(0, l.quantity - l.shipped), 0),
    bad = p.lines.reduce((n, l) => n + l.damaged + l.rejected + l.missing, 0),
    raised = p.disputes.reduce((n, d) => n + d.quantity, 0),
    openDispute = p.disputes.find((d) => d.status === "open"),
    live = p.shipments.filter((s) => s.status !== "cancelled"),
    here = live.find((s) => s.status === "delivered"),
    moving = live.find((s) => !["delivered", "inspected"].includes(s.status)),
    paid = bills.length > 0 && bills.every((b) => b.status === "paid");
  const pay =
      dueMinor > 0 &&
      step(
        "advance",
        "Record the payment that is due",
        `${m(dueMinor)} is due ${due[0]!.due_when === "date" ? "since its date" : DUE[due[0]!.due_when]}. Pay it at your bank first; this only writes it down.`,
        `${at}#payments`,
        "finance",
      ),
    ship =
      is("ready_to_ship") &&
      toShip > 0 &&
      step(
        "add_shipment",
        "Add a shipment",
        `${list(toShip, "unit")} to send.`,
        `/admin/shipments/new?order=${p.id}`,
        "procurement",
      ),
    enterBill =
      !free &&
      !bills.length &&
      is("accepted") &&
      step(
        "enter_bill",
        "Enter the supplier's bill",
        "No bill is entered yet.",
        `${at}#bills`,
        "finance",
        "procurement",
      ),
    dispute =
      bad > raised &&
      step(
        "dispute",
        "Open a dispute",
        `${list(bad - raised, "unit")} came damaged, rejected or missing, and nobody told the supplier yet.`,
        `${at}#disputes`,
        "procurement",
        "warehouse",
      ),
    hold = with_("on_hold"),
    matched = with_("matched"),
    bill =
      (hold &&
        step(
          "bill",
          "Settle the bill",
          `${hold.number} differs from the order.`,
          `/admin/bills/${hold.id}`,
          "finance",
        )) ||
      (matched &&
        step(
          "bill",
          "Approve the bill",
          `${matched.number} matches the order and the goods.`,
          `/admin/bills/${matched.id}`,
          "finance",
        )) ||
      (owed &&
        step(
          "bill",
          "Pay the bill",
          `${m(owed.total_minor - owed.credited_minor - owed.paid_minor)} of ${owed.number} is still owed.`,
          `/admin/bills/${owed.id}`,
          "finance",
        ));
  const main = ended
    ? p.status === "rejected"
      ? step("redraft", "Change it and send it again", "The supplier said no.", at, "procurement")
      : null
    : p.status === "draft"
      ? step(
          "approve",
          "Approve the order",
          "It is a draft. Look over the products and prices first.",
          at,
          "procurement",
        )
      : p.status === "approved"
        ? step(
            "send",
            "Send it to the supplier",
            p.portal
              ? "They get an email and answer in their portal."
              : "This supplier has no login. Send them the PDF yourself, then mark it as sent.",
            at,
            "procurement",
          )
        : p.status === "sent"
          ? !p.portal && step("accepted", "Write down their answer", "You asked. What did they say?", at, "procurement")
          : pay && !is("shipped")
            ? pay
            : p.status === "accepted"
              ? step("started", "Note that they started", "They agreed to the order.", at, "procurement")
              : p.status === "in_procurement"
                ? step("ready", "Note that it is ready", "They are working on it.", at, "procurement")
                : here
                  ? step(
                      "receive",
                      `Count ${here.number}`,
                      "The shipment arrived. Count what is in it.",
                      `/admin/shipments/${here.id}#lines`,
                      "warehouse",
                    )
                  : moving
                    ? step(
                        "follow",
                        `Follow ${moving.number}`,
                        "The goods are on their way.",
                        `/admin/shipments/${moving.id}`,
                        "procurement",
                        "warehouse",
                      )
                    : ship ||
                      dispute ||
                      (openDispute &&
                        step(
                          "dispute",
                          `Settle ${openDispute.number}`,
                          "The supplier still has to answer for these units.",
                          `${at}#disputes`,
                          "procurement",
                          "finance",
                        )) ||
                      bill ||
                      enterBill ||
                      pay ||
                      (p.status === "received" && (free || paid)
                        ? step("close", "Close the order", "Everything arrived and is paid.", at, "procurement")
                        : null);
  return guide(actor, {
    type: "purchase_order",
    id: p.id,
    status: p.status,
    path: [
      ...(p.kind === "order"
        ? ([
            ["approved", is("approved")],
            ["sent", is("sent")],
            ["accepted", is("accepted")],
          ] as [string, boolean][])
        : ([["bought", true]] as [string, boolean][])),
      ["shipped", is("shipped") && toShip === 0],
      ["received", is("received")],
      ...(free
        ? []
        : ([
            ["billed", bills.length > 0],
            ["paid", paid],
          ] as [string, boolean][])),
    ],
    main,
    also: ended || !is("accepted") ? [] : [pay, ship, bill, enterBill, dispute],
    blocked: [
      p.status === "sent" && p.portal && false,
      hold && {
        message: `Bill ${hold.number} differs from the order and cannot be paid.`,
        href: `/admin/bills/${hold.id}`,
      },
    ],
    note:
      p.status === "sent"
        ? "The supplier has to answer in their portal. You can write their answer down for them under More actions."
        : p.status === "closed"
          ? "Finished. Nothing is left to do."
          : p.status === "cancelled"
            ? "This order was cancelled."
            : "Nothing to do now.",
  });
}

const TRIP = ["preparing", "dispatched", "in_transit", "customs_clearance", "released", "delivered", "inspected"];
export function shipment(
  actor: Actor,
  h: Pick<Row<"shipments">, "id" | "status" | "carried_by"> & {
    compliance: { status: string } | null;
    receipts: Pick<Row<"receipt_lines">, "damaged" | "rejected" | "missing">[];
    disputes: Dispute[];
    costs: unknown[];
    run: { status: string } | null;
    lines: { quantity: number; received: number; missing: number }[];
  },
): Guide {
  const at = `/admin/shipments/${h.id}`,
    is = (s: string) => past(TRIP, h.status, s),
    check = h.compliance?.status ?? "pending",
    uncleared = check !== "cleared" && !is("delivered") && h.status !== "cancelled",
    bad = h.receipts.reduce((n, r) => n + r.damaged + r.rejected + r.missing, 0),
    raised = h.disputes.reduce((n, d) => n + d.quantity, 0),
    final = h.run?.status === "final",
    left = h.lines.reduce((n, l) => n + l.quantity - l.received - l.missing, 0);
  const review = step(
      "review",
      "Do the import check",
      "The goods cannot be marked as delivered before it is cleared.",
      `${at}#check`,
      "procurement",
    ),
    cost = step(
      "add_cost",
      "Add a cost",
      "Freight, customs and everything else you paid for this shipment.",
      `${at}#costs`,
      "procurement",
      "finance",
    ),
    move = (key: string, label: string, reason: string) => step(key, label, reason, at, "procurement", "warehouse"),
    dispute =
      bad > raised &&
      step(
        "dispute",
        "Open a dispute",
        `${list(bad - raised, "unit")} came damaged, rejected or missing.`,
        `${at}#disputes`,
        "procurement",
        "warehouse",
      );
  const main =
    h.status === "preparing"
      ? move("dispatched", "Mark it as dispatched", "Press this when the goods leave the supplier.")
      : h.status === "dispatched"
        ? move("in_transit", "Mark it as on the way", "Press this when the carrier or traveler has it.")
        : h.status === "in_transit" && !h.carried_by
          ? move(
              "customs_clearance",
              "Mark it as in customs",
              "Press this when it reaches customs. If it was not held there, mark it as delivered.",
            )
          : h.status === "customs_clearance"
            ? move("released", "Mark it as released", "Press this when customs lets it go.")
            : ["in_transit", "released"].includes(h.status)
              ? uncleared
                ? review
                : move("delivered", "Mark it as delivered", "Press this when it is at your warehouse.")
              : h.status === "delivered"
                ? step(
                    "receive",
                    "Count and inspect the goods",
                    `${list(left, "unit")} to count. Only accepted units can be sold.`,
                    `${at}#lines`,
                    "warehouse",
                  )
                : h.status === "inspected"
                  ? dispute ||
                    (!final &&
                      (h.costs.length
                        ? step(
                            "cost",
                            "Finish the landed cost",
                            "Spread the costs over the units, so your profit is right.",
                            `${at}#costs`,
                            "finance",
                            "procurement",
                          )
                        : cost))
                  : null;
  return guide(actor, {
    type: "shipment",
    id: h.id,
    status: h.status,
    path: [
      ["dispatched", is("dispatched")],
      ["in_transit", is("in_transit")],
      ["released", is("released")],
      ["delivered", is("delivered")],
      ["inspected", is("inspected")],
      ["costed", final],
    ],
    main,
    also:
      h.status === "cancelled"
        ? []
        : [
            ["in_transit"].includes(h.status) &&
              !uncleared &&
              move("delivered", "Mark it as delivered", "It was not held in customs."),
            uncleared && review,
            !final && cost,
            dispute,
            !final &&
              h.status === "inspected" &&
              step("cost", "Finish the landed cost", "", `${at}#costs`, "finance", "procurement"),
            final && step("prices", "Set prices", "The full cost is known now.", "/admin/pricing", "sales"),
          ],
    blocked: [
      check === "blocked" &&
        uncleared && {
          message: "The import check is blocked. Clear it before the goods can be delivered.",
          href: `${at}#check`,
        },
    ],
    note: h.status === "cancelled" ? "This shipment was cancelled." : "Finished. Everything is counted and costed.",
  });
}

export function supplier(
  actor: Actor,
  s: Pick<Row<"suppliers">, "id" | "status"> & { orders: { status: string }[]; bills: Bill[]; portal: boolean },
): Guide {
  const at = `/admin/suppliers/${s.id}`,
    buyable = ["approved", "active"].includes(s.status),
    owed = s.bills.find((b) => ["approved", "partially_paid"].includes(b.status)),
    quick = step(
      "quick_purchase",
      "Record a purchase",
      "You bought there already and have the bill.",
      `/admin/purchase-orders/quick?supplier=${s.id}`,
      "procurement",
    ),
    order = step(
      "new_order",
      "Make a purchase order",
      "Order goods they still have to prepare.",
      `/admin/purchase-orders/new?supplier=${s.id}`,
      "procurement",
    );
  return guide(actor, {
    type: "supplier",
    id: s.id,
    status: s.status,
    path: [
      ...(s.portal || !buyable
        ? ([
            ["registered", !["invited"].includes(s.status)],
            ["approved", buyable],
          ] as [string, boolean][])
        : ([["added", true]] as [string, boolean][])),
      ["first_order", s.orders.some((o) => !["draft", "cancelled", "rejected"].includes(o.status))],
    ],
    main:
      s.status === "under_review"
        ? step(
            "approve",
            "Approve the supplier",
            "They filled in their details. Look them over first.",
            at,
            "procurement",
          )
        : s.status === "suspended"
          ? step(
              "activate",
              "Make them active again",
              "Nothing can be bought here while they are suspended.",
              at,
              "procurement",
            )
          : buyable && (s.portal ? order : quick),
    also: buyable
      ? [
          quick,
          order,
          owed &&
            step("pay", `Pay ${owed.number}`, "This bill is not paid in full.", `/admin/bills/${owed.id}`, "finance"),
        ]
      : [],
    note:
      s.status === "invited"
        ? "They have to open the invitation and choose a password. You can make a new link under More actions."
        : "They still have to fill in their details.",
  });
}

export function bill(
  actor: Actor,
  b: Bill & { issues: { status: string; credit_id: string | null }[]; credits: { status: string }[] },
): Guide {
  const at = `/admin/bills/${b.id}`,
    owed = b.total_minor - b.credited_minor - b.paid_minor,
    open = b.issues.filter((i) => i.status === "open"),
    undecided = open.filter((i) => !i.credit_id).length,
    credit = b.credits.some((c) => c.status === "draft"),
    is = (s: string) => past(["submitted", "on_hold", "matched", "approved", "partially_paid", "paid"], b.status, s);
  return guide(actor, {
    type: "supplier_bill",
    id: b.id,
    status: b.status,
    path: [
      ["matched", is("matched")],
      ["approved", is("approved")],
      ["paid", b.status === "paid"],
    ],
    main:
      b.status === "submitted"
        ? step(
            "match",
            "Match it now",
            "It is matched by itself when the goods are counted. Do it now if you do not want to wait.",
            at,
            "finance",
            "procurement",
          )
        : b.status === "on_hold"
          ? undecided
            ? step(
                "settle",
                "Settle the differences",
                `${list(undecided, "difference")} between the bill and the order.`,
                `${at}#differences`,
                "finance",
              )
            : credit &&
              step("credit", "Decide on the credit note", "The bill waits for it.", `${at}#credits`, "finance")
          : b.status === "matched"
            ? step("approve", "Approve it for payment", "The bill, the order and the goods agree.", at, "finance")
            : ["approved", "partially_paid"].includes(b.status) &&
              step(
                "pay",
                "Pay it and write it down",
                `${formatMoney(owed, b.currency)} is still owed. Pay it at your bank first; Alankara never moves money.`,
                `${at}#payments`,
                "finance",
              ),
    also: [
      credit && step("credit", "Decide on the credit note", "", `${at}#credits`, "finance"),
      b.status === "on_hold" && step("match", "Match again", "", at, "finance", "procurement"),
    ],
    note: b.status === "paid" ? "Paid in full. Nothing is left to do." : "This bill was rejected.",
  });
}

const SALE = [
  "received",
  "payment_pending",
  "payment_confirmed",
  "picking",
  "packing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "closed",
];
/** What each state of a customer's return asks for. */
const RETURN: Record<string, [label: string, reason: string, ...roles: Role[]]> = {
  requested: ["Approve or reject the return", "The customer waits for an answer.", "sales", "fulfillment", "warehouse"],
  received: ["Inspect what came back", "Say which units can be sold again.", "warehouse", "fulfillment"],
  inspected: ["Refund or replace", "The goods are inspected.", "sales", "finance"],
  approved: ["Note that it arrived", "The parcel is on its way back.", "sales", "fulfillment", "warehouse"],
};
export function order(
  actor: Actor,
  o: Pick<Row<"orders">, "id" | "status" | "exception" | "cancel_requested_at" | "cancel_reason"> & {
    lines: { variant_id: string | null; quantity: number; cancelled: number; fulfilled: number; held: number | null }[];
    parcels: { id: string; number: string; status: string }[];
    returns: { number: string; status: string }[];
  },
): Guide {
  const at = `/admin/orders/${o.id}`,
    is = (s: string) => past(SALE, o.status, s),
    ended = ["cancelled", "closed"].includes(o.status),
    left = o.lines.reduce((n, l) => n + (l.variant_id ? l.quantity - l.cancelled - l.fulfilled : 0), 0),
    parcel = (s: string) => o.parcels.find((p) => p.status === s),
    packed = parcel("packed"),
    moving = parcel("shipped"),
    back = ["requested", "received", "inspected", "approved"].flatMap((s) =>
      o.returns.filter((r) => r.status === s),
    )[0],
    handle =
      back &&
      step(
        "return",
        RETURN[back.status]![0],
        `${back.number}. ${RETURN[back.status]![1]}`,
        `${at}#returns`,
        ...(RETURN[back.status]!.slice(2) as Role[]),
      ),
    asked = o.cancel_requested_at && !is("shipped") && !ended,
    pack =
      !packed &&
      left > 0 &&
      step("pack", "Pack a parcel", `${list(left, "unit")} to pack.`, `${at}#pack`, "fulfillment"),
    ship =
      packed &&
      step(
        "ship",
        `Ship ${packed.number}`,
        "Add the tracking number. Stock goes down when it ships.",
        `${at}#parcels`,
        "fulfillment",
      ),
    deliver =
      moving &&
      step(
        "deliver",
        `Mark ${moving.number} as delivered`,
        "Press this when the carrier says it arrived.",
        `${at}#parcels`,
        "fulfillment",
      );
  const main = ended
    ? handle
    : asked
      ? step(
          "cancel_request",
          "Decide on the cancellation",
          `The customer asks to cancel${o.cancel_reason && `. Reason: ${o.cancel_reason}`}`,
          at,
          "sales",
        )
      : ["received", "payment_pending"].includes(o.status)
        ? step(
            "payment",
            "Look at the payment",
            "The payment is not confirmed yet. Do not ship before it is.",
            `${at}#payments`,
            "sales",
            "finance",
          )
        : o.status === "payment_confirmed"
          ? step(
              "picking",
              "Start picking",
              `Paid. ${list(
                o.lines.reduce((n, l) => n + (l.held ?? 0), 0),
                "unit is",
                "units are",
              )} held for it.`,
              at,
              "fulfillment",
            )
          : o.status === "picking"
            ? step(
                "packing",
                "Say that it is picked",
                "Take the units from the shelf with the picking list.",
                at,
                "fulfillment",
              )
            : ship ||
              (["packing", "ready_to_ship", "shipped"].includes(o.status) && pack) ||
              deliver ||
              handle ||
              (o.status === "delivered"
                ? step(
                    "close",
                    "Close the order",
                    "It is delivered. Close it when you expect no return.",
                    at,
                    "fulfillment",
                    "sales",
                  )
                : null);
  return guide(actor, {
    type: "order",
    id: o.id,
    status: o.status,
    path: [
      ["paid", is("payment_confirmed")],
      ["picked", is("packing")],
      ["packed", is("ready_to_ship")],
      ["shipped", is("shipped") && left <= 0],
      ["delivered", is("delivered")],
    ],
    main,
    also: [
      handle,
      !ended && is("packing") && !asked && deliver,
      o.status === "picking" &&
        step("print", "Print the picking list", "", `/api/v1/orders/picking-list?id=${o.id}`, "fulfillment"),
    ],
    blocked: [!ended && o.exception !== "" && { message: o.exception, href: at }],
    note: o.status === "cancelled" ? "This order was cancelled." : "Finished. Nothing is left to do.",
  });
}

export function proposal(
  actor: Actor,
  p: Pick<Row<"proposals">, "id" | "status" | "product_id" | "supplier_id">,
): Guide {
  const at = `/admin/proposals/${p.id}`;
  return guide(actor, {
    type: "proposal",
    id: p.id,
    status: p.status,
    path: [
      ["submitted", true],
      ["approved", p.status === "approved"],
    ],
    main: ["submitted", "negotiating"].includes(p.status)
      ? step(
          "approve",
          "Answer the supplier",
          "Approve the product, reject it, or write a message about the price.",
          at,
          "procurement",
        )
      : p.status === "approved" &&
        p.product_id !== null &&
        step(
          "order",
          "Order this product",
          "It is in your catalog now.",
          `/admin/purchase-orders/new?product=${p.product_id}&supplier=${p.supplier_id}`,
          "procurement",
        ),
    also: [
      p.status === "approved" &&
        p.product_id !== null &&
        step(
          "product",
          "Finish the product",
          "Add its price and photos, then publish it.",
          `/admin/products/${p.product_id}`,
          "sales",
          "procurement",
        ),
    ],
    note: "Nothing to do. The supplier can send it again with changes.",
  });
}

export function product(
  actor: Actor,
  d: {
    product: Pick<Row<"products">, "id" | "status" | "web_status">;
    review: { checks: { key: string; ok: boolean; severity: string; message: string; step: string; field: string }[] };
    changed: boolean;
    changes: { label: string }[];
    live: { version: number; slug: string } | null;
    variants: { sku: string; active: boolean; free: number }[];
  },
): Guide {
  const { id, status, web_status } = d.product,
    edit = (s: string, field = "") => `/admin/products/${id}/edit?step=${s}${field && `&field=${field}`}`,
    live = web_status === "published",
    missing = d.review.checks.filter((c) => !c.ok && c.severity === "blocker"),
    first = missing[0],
    out = d.variants.filter((v) => v.active && v.free <= 0),
    order = step(
      "order",
      "Order more",
      `${out.map((v) => v.sku).join(", ")} shows as sold out.`,
      `/admin/purchase-orders/new?product=${id}`,
      "procurement",
    ),
    view =
      d.live &&
      live &&
      step(
        "view",
        "View on website",
        `Customers see version ${d.live.version}.`,
        `/products/${d.live.slug}`,
        "sales",
        "procurement",
        "warehouse",
        "fulfillment",
        "finance",
      );
  return guide(actor, {
    type: "product",
    id,
    status: status === "archived" ? "archived" : web_status,
    path: d.review.checks.filter((c) => c.severity === "blocker").map((c) => [c.key, c.ok]),
    main:
      status === "archived"
        ? null
        : first
          ? step("fix", "Fix what is missing", first.message, edit(first.step, first.field), "sales", "procurement")
          : !live
            ? step(
                "publish",
                "Review and publish",
                "The checklist is complete. Look it over once more, then publish it.",
                edit("review"),
                "sales",
              )
            : d.changed
              ? step(
                  "publish",
                  "Publish the changes",
                  `Changed and not yet public: ${d.changes.map((c) => c.label.toLowerCase()).join(", ")}. Customers still see version ${d.live?.version}.`,
                  edit("review"),
                  "sales",
                )
              : out.length > 0 && order,
    also: [
      missing.length > 1 &&
        step("all", `See all ${missing.length} missing things`, "", edit("review"), "sales", "procurement"),
      out.length > 0 && live && order,
      view,
    ],
    note:
      status === "archived"
        ? "Archived. Bring it back as a draft to sell it again."
        : `Nothing to do. Customers see version ${d.live?.version}.`,
  });
}

export function request(
  actor: Actor,
  r: Pick<Row<"sourcing_requests">, "id" | "status" | "variant_id" | "quantity"> & {
    quotes: Pick<Row<"quotations">, "status" | "supplier_id" | "unit_cost_minor" | "currency">[];
  },
): Guide {
  const chosen = r.quotes.find((q) => q.status === "selected"),
    waiting = r.quotes.filter((q) => q.status === "submitted").length,
    open = r.status === "open";
  return guide(actor, {
    type: "sourcing_request",
    id: r.id,
    status: r.status,
    path: [
      ["quoted", r.quotes.length > 0],
      ["chosen", Boolean(chosen)],
    ],
    main: open
      ? waiting > 0 &&
        step(
          "choose",
          "Choose a quote",
          `${list(waiting, "supplier")} answered. The cheapest is first.`,
          `/admin/sourcing/${r.id}#quotes`,
          "procurement",
        )
      : chosen &&
        r.variant_id !== null &&
        step(
          "order",
          "Make purchase order",
          "The supplier, the quantity and the price are filled in for you.",
          `/admin/purchase-orders/new?${new URLSearchParams({
            supplier: chosen.supplier_id,
            variant: r.variant_id,
            quantity: String(r.quantity),
            cost: String(chosen.unit_cost_minor),
            currency: chosen.currency,
          })}`,
          "procurement",
        ),
    note: open
      ? "Nobody answered yet."
      : chosen
        ? "This was for a new product. Ask the supplier to send it as a product proposal, approve it, then order."
        : "This request was closed without a quote.",
  });
}
