import { describe, expect, it } from "vitest";
import * as guide from "@/services/guide";
import type { Actor, Role } from "@alankara/shared/types/actor";

const who = (...roles: Role[]) => ({ userId: "u", email: "", roles, supplierId: null }) as unknown as Actor,
  boss = who("admin");
const main = (g: { recommendedAction: { key: string } | null }) => g.recommendedAction?.key ?? null;

describe("a customer order", () => {
  type O = Parameters<typeof guide.order>[1];
  const o = (more: Partial<O>): O => ({
    id: "o1",
    status: "payment_confirmed",
    exception: "",
    cancel_requested_at: null,
    cancel_reason: "",
    lines: [{ variant_id: "v", quantity: 2, cancelled: 0, fulfilled: 0, held: 2 }],
    parcels: [],
    returns: [],
    ...more,
  });
  const packed = [{ variant_id: "v", quantity: 2, cancelled: 0, fulfilled: 2, held: 0 }],
    parcel = (status: string) => [{ id: "p", number: "PKG-1", status }];
  it("is guided from payment to delivery", () => {
    expect(main(guide.order(boss, o({ status: "payment_pending" })))).toBe("payment");
    expect(main(guide.order(boss, o({})))).toBe("picking");
    expect(main(guide.order(boss, o({ status: "picking" })))).toBe("packing");
    expect(main(guide.order(boss, o({ status: "packing" })))).toBe("pack");
    expect(main(guide.order(boss, o({ status: "ready_to_ship", lines: packed, parcels: parcel("packed") })))).toBe(
      "ship",
    );
    expect(main(guide.order(boss, o({ status: "shipped", lines: packed, parcels: parcel("shipped") })))).toBe(
      "deliver",
    );
    expect(main(guide.order(boss, o({ status: "delivered", lines: packed, parcels: parcel("delivered") })))).toBe(
      "close",
    );
    const done = guide.order(boss, o({ status: "closed", lines: packed, parcels: parcel("delivered") }));
    expect(done.recommendedAction).toBeNull();
    expect(done.pendingActivities).toEqual([]);
  });
  it("puts a cancellation first, and a second parcel before the first one arrives", () => {
    expect(main(guide.order(boss, o({ status: "picking", cancel_requested_at: new Date() })))).toBe("cancel_request");
    const half = [{ variant_id: "v", quantity: 2, cancelled: 0, fulfilled: 1, held: 1 }];
    const g = guide.order(boss, o({ status: "shipped", lines: half, parcels: parcel("shipped") }));
    expect(main(g)).toBe("pack");
    expect(g.secondaryActions.map((a) => a.key)).toContain("deliver");
    expect(g.pendingActivities).toContain("shipped");
  });
  it("handles returns before it is closed, and still afterwards", () => {
    const returns = [{ number: "RET-1", status: "received" }];
    expect(main(guide.order(boss, o({ status: "delivered", lines: packed, returns })))).toBe("return");
    expect(main(guide.order(boss, o({ status: "closed", lines: packed, returns })))).toBe("return");
  });
  it("shows no button to someone who may not use it, and says who can", () => {
    const g = guide.order(who("finance"), o({}));
    expect(g.recommendedAction).toBeNull();
    expect(g.note).toContain("start picking");
  });
});

describe("a purchase order", () => {
  type P = Parameters<typeof guide.purchaseOrder>[1];
  const p = (more: Partial<P>): P => ({
    id: "p1",
    status: "draft",
    kind: "order",
    currency: "INR",
    lines: [{ quantity: 10, shipped: 0, damaged: 0, rejected: 0, missing: 0 }],
    bills: [],
    schedule: [],
    disputes: [],
    shipments: [],
    portal: false,
    ...more,
  });
  const all = { quantity: 10, shipped: 10, damaged: 0, rejected: 0, missing: 0 },
    ship = (status: string) => [{ id: "s1", number: "SHP-1", status }],
    bill = (status: string) => [
      { id: "b1", number: "BILL-1", status, total_minor: 1000, credited_minor: 0, paid_minor: 0, currency: "INR" },
    ];
  it("is guided until it is paid", () => {
    const key = (more: Partial<P>) => main(guide.purchaseOrder(boss, p(more)));
    expect(key({})).toBe("approve");
    expect(key({ status: "approved" })).toBe("send");
    expect(key({ status: "sent" })).toBe("accepted");
    expect(key({ status: "sent", portal: true })).toBeNull();
    expect(key({ status: "accepted" })).toBe("started");
    expect(key({ status: "in_procurement" })).toBe("ready");
    expect(key({ status: "ready_to_ship" })).toBe("add_shipment");
    expect(key({ status: "shipped", lines: [all], shipments: ship("in_transit") })).toBe("follow");
    expect(key({ status: "shipped", lines: [all], shipments: ship("delivered") })).toBe("receive");
    const received = { status: "received", lines: [all], shipments: ship("inspected") };
    expect(key(received)).toBe("enter_bill");
    expect(key({ ...received, bills: bill("matched") })).toBe("bill");
    expect(key({ ...received, bills: bill("paid") })).toBe("close");
    expect(key({ status: "closed" })).toBeNull();
  });
  it("asks for the payment that is due before the goods move", () => {
    const schedule = [{ state: "due", due_when: "acceptance", left_minor: 500 }] as unknown as P["schedule"];
    expect(main(guide.purchaseOrder(boss, p({ status: "accepted", schedule })))).toBe("advance");
  });
  it("asks for a dispute only while units are not reported", () => {
    const received = {
      status: "received",
      lines: [{ ...all, damaged: 2 }],
      shipments: ship("inspected"),
      bills: bill("paid"),
    };
    expect(main(guide.purchaseOrder(boss, p(received)))).toBe("dispute");
    const disputes = [{ status: "resolved", quantity: 2, number: "DSP-1" }];
    expect(main(guide.purchaseOrder(boss, p({ ...received, disputes })))).toBe("close");
  });
});

describe("a shipment", () => {
  type H = Parameters<typeof guide.shipment>[1];
  const h = (more: Partial<H>): H => ({
    id: "s1",
    status: "preparing",
    carried_by: "",
    compliance: { status: "cleared" },
    receipts: [],
    disputes: [],
    costs: [],
    run: null,
    lines: [{ quantity: 5, received: 0, missing: 0 }],
    ...more,
  });
  it("needs its import check before it can be delivered", () => {
    expect(main(guide.shipment(boss, h({ status: "released", compliance: null })))).toBe("review");
    const stopped = guide.shipment(boss, h({ status: "released", compliance: { status: "blocked" } }));
    expect(stopped.blockingIssues).toHaveLength(1);
    expect(main(guide.shipment(boss, h({ status: "released" })))).toBe("delivered");
  });
  it("skips customs when a person carries it, and ends with its cost", () => {
    expect(main(guide.shipment(boss, h({ status: "in_transit", carried_by: "Me" })))).toBe("delivered");
    expect(main(guide.shipment(boss, h({ status: "in_transit" })))).toBe("customs_clearance");
    expect(main(guide.shipment(boss, h({ status: "delivered" })))).toBe("receive");
    expect(main(guide.shipment(boss, h({ status: "inspected" })))).toBe("add_cost");
    expect(main(guide.shipment(boss, h({ status: "inspected", costs: [{}] })))).toBe("cost");
    expect(main(guide.shipment(boss, h({ status: "inspected", run: { status: "final" } })))).toBeNull();
  });
});
