import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as bills from "@/services/bills";
import * as costing from "@/services/costing";
import * as disputes from "@/services/disputes";
import * as drafts from "@/services/drafts";
import * as orders from "@/services/purchase-orders";
import * as reads from "@/services/reads";
import * as shipments from "@/services/shipments";
import * as suppliers from "@/services/suppliers";
import { create as quickPurchase } from "@/services/quick-purchase";
import { receive } from "@/services/receiving";
import type { Actor } from "@alankara/shared/types/actor";
import * as pv from "@/validators/purchasing";
import * as sv from "@/validators/suppliers";
import { WORK } from "@alankara/shared/utilities/work";
import { world, type World } from "../support/setup";

let w: World;
beforeAll(async () => {
  w = await world("alankara_buying");
}, 60_000);
afterAll(() => w.stop());

const shop = (more: object = {}) =>
  pv.quickPurchase.parse({
    shop: { name: "Charminar Pearls", phone: "", place: "Hyderabad" },
    warehouse_id: w.warehouse.id,
    invoice_number: "A-17",
    invoice_date: "2026-02-01",
    lines: [
      { name: "Pearl choker", quantity: 10, unit_cost_minor: 100000 },
      { name: "Pearl studs", quantity: 20, unit_cost_minor: 50000 },
    ],
    tax_cost_minor: 60000,
    tax_recoverable_minor: 20000,
    total_minor: 2080000,
    ...more,
  });
const count = async (shipmentId: string, bad: Partial<Record<"damaged" | "missing" | "rejected", number>> = {}) => {
  const lines = await w.sql`select * from shipment_lines where shipment_id = ${shipmentId} order by quantity`;
  const off = Object.values(bad).reduce((a, b) => a + b, 0);
  return receive(w.boss, shipmentId, {
    idempotency_key: crypto.randomUUID(),
    note: "",
    lines: lines.map((l, i) => ({
      shipment_line_id: l.id as string,
      bin_id: w.bin,
      batch_number: "",
      accepted: (l.quantity as number) - (i ? 0 : off),
      damaged: i ? 0 : (bad.damaged ?? 0),
      rejected: i ? 0 : (bad.rejected ?? 0),
      missing: i ? 0 : (bad.missing ?? 0),
      note: "",
    })),
  });
};

describe("quick purchase", () => {
  it("makes the shop, the order, the bill, the payment and the shipment in one step, and only once", async () => {
    const d = await drafts.start(w.boss, { kind: "quick_purchase", title: "Pearls", data: {} });
    await w.sql`insert into documents (owner_type, owner_id, kind, filename, mime, size_bytes, path, uploaded) values ('draft', ${d.id}, 'invoice', 'bill.jpg', 'image/jpeg', 10, 'internal/bill.jpg', true)`;
    const input = shop({
      draft_id: d.id,
      carried_by: "Me",
      payment: { amount_minor: 2080000, method: "UPI", reference: "UPI-1", paid_on: "2026-02-01" },
    });
    const made = await quickPurchase(w.boss, input),
      again = await quickPurchase(w.boss, input);
    expect(made.number).toBe("DP-00001");
    expect(again).toMatchObject({ id: made.id, repeated: true });
    const po = await reads.purchaseOrder(w.boss, made.id);
    expect(po).toMatchObject({ kind: "direct", status: "ready_to_ship", total_minor: 2080000 });
    expect(po.supplier).toMatchObject({ name: "Charminar Pearls", status: "active" });
    expect(po.bills).toHaveLength(1);
    const [doc] = await w.sql`select owner_type, owner_id from documents where path = 'internal/bill.jpg'`;
    expect(doc).toMatchObject({ owner_type: "supplier_bill", owner_id: made.bill_id });

    // Carried goods need no airline papers, and still need the import check.
    await shipments.move(w.boss, made.shipment_id!, "dispatched", "");
    await shipments.move(w.boss, made.shipment_id!, "in_transit", "");
    await expect(shipments.move(w.boss, made.shipment_id!, "delivered", "")).rejects.toThrow("import compliance");
    await shipments.reviewCompliance(w.boss, made.shipment_id!, { status: "cleared", notes: "declared" });
    await shipments.move(w.boss, made.shipment_id!, "delivered", "");
    await count(made.shipment_id!);

    // 1,000 rupees and its share of the tax you cannot claim back, 30 rupees, at 0.012.
    const [lot] =
      await w.sql`select l.unit_cost_minor from lots l join receipt_lines r on r.id = l.receipt_line_id where r.accepted = 10`;
    expect(Number(lot!.unit_cost_minor)).toBe(1236);
    const run = await costing.runLandedCost(w.boss, made.shipment_id!, { finalize: true, absorb_losses: false });
    expect(run.purchase_minor).toBe(24720);

    // The tax on the bill is expected, so it matches by itself, and the payment settles it on approval.
    const bill = await reads.bill(w.boss, made.bill_id!);
    expect(bill.status).toBe("matched");
    expect((await bills.approve(w.boss, made.bill_id!)).status).toBe("paid");
    const [event] =
      await w.sql`select lines from financial_events where source_id = ${made.bill_id!} and type = 'supplier.bill.created'`;
    expect(event!.lines).toContainEqual({ description: "Tax to claim back", amount_minor: 20000 });
  });
  it("books the bill at the rate you typed, also when Settings has none", async () => {
    await w.sql`insert into currencies (code, name) values ('AED', 'Dirham') on conflict do nothing`;
    const made = await quickPurchase(
      w.boss,
      shop({
        currency: "AED",
        fx_rate: "0.2723",
        invoice_number: "A-AED",
        shop: { name: "Deira Gold", phone: "", place: "Dubai" },
      }),
    );
    const [bill] = await w.sql`select currency, fx_rate from supplier_bills where id = ${made.bill_id!}`;
    expect([bill!.currency, Number(bill!.fx_rate)]).toEqual(["AED", 0.2723]);
  });
  it("saves nothing when the bill does not add up", async () => {
    const before = await w.sql`select count(*)::int as n from suppliers`;
    await expect(quickPurchase(w.boss, shop({ total_minor: 2000000 }))).rejects.toThrow("come to");
    await expect(
      quickPurchase(
        w.boss,
        shop({
          shop: { name: "Other" },
          payment: { amount_minor: 1, method: "Cash", reference: "x", paid_on: "2030-01-01" },
        }),
      ),
    ).rejects.toThrow("after it is made");
    expect(await w.sql`select count(*)::int as n from suppliers`).toEqual(before);
  });
});

describe("purchase orders", () => {
  it("cannot skip approval, and keep their payment schedule at 100%", async () => {
    const s = await suppliers.add(w.boss, sv.supplier.parse({ name: "Etikoppaka Toys" })),
      [v] = await w.sql`select id from variants limit 1`,
      input = pv.purchaseOrder.parse({
        supplier_id: s.id,
        warehouse_id: w.warehouse.id,
        lines: [{ variant_id: v!.id, quantity: 10, unit_cost_minor: 10000 }],
        terms: [
          { due_when: "confirmed", percent_bp: 3000 },
          { due_when: "inspected", percent_bp: 7000 },
        ],
      });
    await expect(orders.create(w.boss, { ...input, terms: input.terms!.slice(1) })).rejects.toThrow("100%");
    const po = await orders.create(w.boss, input);
    expect(po).toMatchObject({
      advance_bp: 3000,
      payment_terms: "30% when the order is confirmed, 70% after the goods are checked",
    });
    await expect(orders.supplierMove(w.boss, po.id, "accepted", "")).rejects.toThrow("Approve and send it first");
    for (const step of ["approved", "sent"] as const) await orders.staffMove(w.boss, po.id, step, "");
    await orders.supplierMove(w.boss, po.id, "accepted", "On the phone");
    const read = await reads.purchaseOrder(w.boss, po.id);
    expect(read.schedule.map((p) => [p.amount_minor, p.state])).toEqual([
      [30000, "due"],
      [70000, "later"],
    ]);
  });
  it("warn before freight is paid twice", async () => {
    const s = await suppliers.add(w.boss, sv.supplier.parse({ name: "Pochampally Weavers" })),
      [v] = await w.sql`select id from variants limit 1`,
      po = await orders.create(
        w.boss,
        pv.purchaseOrder.parse({
          supplier_id: s.id,
          warehouse_id: w.warehouse.id,
          incoterm: "CIF",
          lines: [{ variant_id: v!.id, quantity: 2, unit_cost_minor: 10000 }],
        }),
      );
    for (const step of ["approved", "sent"] as const) await orders.staffMove(w.boss, po.id, step, "");
    for (const step of ["accepted", "in_procurement", "ready_to_ship"] as const)
      await orders.supplierMove(w.boss, po.id, step, "");
    const [line] = await w.sql`select id from po_lines where purchase_order_id = ${po.id}`,
      h = await shipments.create(w.boss, pv.shipment.parse({ lines: [{ po_line_id: line!.id, quantity: 2 }] }));
    const freight = pv.cost.parse({ type: "freight", amount_minor: 5000, cost_date: "2026-02-10" });
    await expect(shipments.addCost(w.boss, h.id, freight)).rejects.toThrow("already includes");
    await expect(shipments.addCost(w.boss, h.id, { ...freight, even_so: true })).resolves.toMatchObject({
      base_minor: 5000,
    });
    await shipments.setPackages(
      w.boss,
      h.id,
      pv.packages.parse({
        packages: [
          { number: "1", weight_g: 4000 },
          { number: "2", weight_g: 6000 },
        ],
      }).packages,
    );
    expect(await reads.shipment(w.boss, h.id)).toMatchObject({ cartons: 2, weight_g: 10000 });
  });
});

describe("disputes", () => {
  let s: Actor;
  const bought = async (quantity = 10, bad: Parameters<typeof count>[1] = { damaged: 2 }) => {
    const v = await w.product(s, `D-${crypto.randomUUID().slice(0, 6)}`, 10000),
      { po, shipment } = await w.delivered(s, [{ variant_id: v.id, quantity, unit_cost_minor: 10000 }]);
    await count(shipment.id, bad);
    const [line] = await w.sql`select * from po_lines where purchase_order_id = ${po.id}`;
    const charge = () =>
      bills.submit(
        w.boss,
        pv.bill.parse({
          purchase_order_id: po.id,
          supplier_invoice_number: crypto.randomUUID().slice(0, 8),
          invoice_date: "2026-02-01",
          lines: [{ po_line_id: line!.id, quantity, unit_cost_minor: 10000 }],
        }),
      );
    return { po, shipment, line: line!.id as string, charge };
  };
  const claim = (line: string, quantity = 2, more: object = {}) =>
    disputes.open(w.boss, pv.dispute.parse({ po_line_id: line, reason: "damaged", quantity, ...more }));
  const settle = (id: string, outcome: string, more: object = {}) =>
    disputes.answer(w.boss, id, pv.disputeAnswer.parse({ outcome, ...more }));
  beforeAll(async () => {
    s = await w.supplier("disputes@supplier.test", "Dispute Crafts");
  });

  it("cover each bad unit once and credit it once", async () => {
    const { line, charge } = await bought();
    await expect(claim(line, 3)).rejects.toThrow("Only 2");
    const d = await claim(line);
    await expect(claim(line, 1)).rejects.toThrow("left to dispute");
    await expect(settle(d.id, "credit")).rejects.toThrow("No bill charges");
    const bill = await charge();
    expect(bill.status).toBe("on_hold");
    await expect(settle(d.id, "not_billed")).rejects.toThrow("charges these units");
    const agreed = await settle(d.id, "credit");
    expect(agreed.status).toBe("agreed");
    const [e] = await w.sql`select * from match_exceptions where bill_id = ${bill.id} and status <> 'superseded'`;
    expect(e!.credit_id).toBe(agreed.credit_id);
    await expect(bills.resolve(w.boss, e!.id, { resolution: "credit", note: "x" })).rejects.toThrow("already");
    await bills.decideCredit(w.boss, agreed.credit_id!, true);
    const after = await reads.bill(w.boss, bill.id);
    expect(after).toMatchObject({ status: "matched", credited_minor: 20000 });
    const [closed] = await w.sql`select status from supplier_disputes where id = ${d.id}`;
    expect(closed!.status).toBe("closed");
  });
  it("end with the bill's own credit when that comes first", async () => {
    const { line, charge } = await bought(),
      d = await claim(line),
      bill = await charge(),
      [e] = await w.sql`select id from match_exceptions where bill_id = ${bill.id} and status = 'open'`;
    const r = await bills.resolve(w.boss, e!.id, { resolution: "credit", note: "Two broken" });
    const [now] = await w.sql`select status, credit_id from supplier_disputes where id = ${d.id}`;
    expect(now).toMatchObject({ status: "agreed", credit_id: r.credit_id });
    await bills.decideCredit(w.boss, r.credit_id!, false);
    const [back] = await w.sql`select status, credit_id from supplier_disputes where id = ${d.id}`;
    expect(back).toMatchObject({ status: "open", credit_id: null });
  });
  it("end with a free replacement at the cost already paid", async () => {
    const { line, charge } = await bought(),
      d = await claim(line),
      bill = await charge();
    const r = await settle(d.id, "replacement");
    expect((await reads.bill(w.boss, bill.id)).status).toBe("matched");
    const po = await reads.purchaseOrder(w.boss, r.replacement_order_id!);
    expect(po).toMatchObject({ kind: "replacement", status: "accepted", total_minor: 0 });
    expect(po.number).toMatch(/^RPL-/);
    for (const step of ["in_procurement", "ready_to_ship"] as const) await orders.supplierMove(s, po.id, step, "");
    await expect(
      bills.submit(
        w.boss,
        pv.bill.parse({
          purchase_order_id: po.id,
          supplier_invoice_number: "R1",
          invoice_date: "2026-02-01",
          lines: [{ po_line_id: po.lines[0]!.id, quantity: 1, unit_cost_minor: 1 }],
        }),
      ),
    ).rejects.toThrow("free");
    const h = await w.sendShipment(s, po.id);
    await count(h.id);
    const [lot] =
      await w.sql`select l.unit_cost_minor from lots l join receipt_lines r on r.id = l.receipt_line_id join receipts rc on rc.id = r.receipt_id where rc.shipment_id = ${h.id}`;
    expect(Number(lot!.unit_cost_minor)).toBe(120);
    const [done] = await w.sql`select status from supplier_disputes where id = ${d.id}`;
    expect(done!.status).toBe("closed");
    expect((await orders.staffMove(w.boss, po.id, "closed", "")).status).toBe("closed");
  });
  it("credit only their own units, and leave the rest of the bill's difference open", async () => {
    const { line, charge } = await bought(10, { damaged: 2, missing: 1 }),
      broken = await claim(line, 2),
      bill = await charge();
    const [late] = await w.sql`select id from receipt_lines where po_line_id = ${line} and missing = 1`;
    const first = await settle(broken.id, "credit");
    await bills.decideCredit(w.boss, first.credit_id!, true);
    expect(await reads.bill(w.boss, bill.id)).toMatchObject({ status: "on_hold", credited_minor: 20000 });
    const lost = await claim(line, 1, { reason: "missing", receipt_line_id: late!.id }),
      second = await settle(lost.id, "credit");
    await bills.decideCredit(w.boss, second.credit_id!, true);
    expect(await reads.bill(w.boss, bill.id)).toMatchObject({ status: "matched", credited_minor: 30000 });
  });
  it("replace what no credit covers, and never what one does", async () => {
    const a = await bought(10, { damaged: 2, missing: 1 }),
      broken = await claim(a.line, 2),
      bill = await a.charge(),
      lost = await claim(a.line, 1, { reason: "missing" });
    const credit = await settle(broken.id, "credit");
    await bills.decideCredit(w.boss, credit.credit_id!, true);
    await settle(lost.id, "replacement");
    expect((await reads.bill(w.boss, bill.id)).status).toBe("matched");

    const b = await bought(),
      whole = await b.charge(),
      [e] = await w.sql`select id from match_exceptions where bill_id = ${whole.id} and status = 'open'`,
      r = await bills.resolve(w.boss, e!.id, { resolution: "credit", note: "Two broken" });
    await bills.decideCredit(w.boss, r.credit_id!, true);
    const twice = await claim(b.line);
    await expect(settle(twice.id, "replacement")).rejects.toThrow("already covers");
  });
  it("all end with one credit for the whole difference", async () => {
    const { line, charge } = await bought(10, { damaged: 2, missing: 1 }),
      two = [await claim(line, 2), await claim(line, 1, { reason: "missing" })].map((d) => d.id),
      bill = await charge(),
      [e] = await w.sql`select id from match_exceptions where bill_id = ${bill.id} and status = 'open'`,
      r = await bills.resolve(w.boss, e!.id, { resolution: "credit", note: "All three" });
    await bills.decideCredit(w.boss, r.credit_id!, true);
    const ends = await w.sql`select status from supplier_disputes where id = any(${two})`;
    expect(ends.map((d) => d.status)).toEqual(["closed", "closed"]);
  });
  it("use a credit once when two bills are approved at the same moment", async () => {
    const own = await w.supplier("credit@supplier.test", "Credit Crafts"),
      make = async () => {
        const v = await w.product(own, `C-${crypto.randomUUID().slice(0, 6)}`, 10000),
          { po, shipment } = await w.delivered(own, [{ variant_id: v.id, quantity: 10, unit_cost_minor: 10000 }]);
        await count(shipment.id);
        const [line] = await w.sql`select id from po_lines where purchase_order_id = ${po.id}`;
        return bills.submit(
          w.boss,
          pv.bill.parse({
            purchase_order_id: po.id,
            supplier_invoice_number: crypto.randomUUID().slice(0, 8),
            invoice_date: "2026-02-01",
            lines: [{ po_line_id: line!.id, quantity: 10, unit_cost_minor: 10000 }],
          }),
        );
      };
    const paid = await make();
    await bills.approve(w.boss, paid.id);
    await bills.recordPayment(
      w.boss,
      pv.payment.parse({
        idempotency_key: crypto.randomUUID(),
        bill_id: paid.id,
        amount_minor: 100000,
        method: "Wire",
        reference: "W2",
        paid_on: "2026-02-05",
      }),
    );
    const c = await bills.addCredit(w.boss, paid.id, { amount_minor: 15000, reason: "Goodwill", return_id: null });
    await bills.decideCredit(w.boss, c.id, true);
    const next = [await make(), await make(), await make(), await make()];
    await Promise.all(next.map((b) => bills.approve(w.boss, b.id)));
    const [used] = await w.sql`select sum(amount_minor)::int as n from supplier_credit_uses where credit_id = ${c.id}`;
    expect(used!.n).toBe(15000);
  });
  it("keep a replacement free when only part of it ships", async () => {
    const { line } = await bought(),
      r = await settle((await claim(line)).id, "replacement"),
      id = r.replacement_order_id!;
    for (const step of ["in_procurement", "ready_to_ship"] as const) await orders.supplierMove(s, id, step, "");
    await w.sendShipment(s, id, 1);
    await orders.cancelRemaining(w.boss, id, "They have no more");
    expect(await reads.purchaseOrder(w.boss, id)).toMatchObject({ total_minor: 0, lines: [{ quantity: 1 }] });
  });
  it("open again when the replacement is cancelled", async () => {
    const { line } = await bought(),
      d = await claim(line),
      r = await settle(d.id, "replacement");
    await orders.staffMove(w.boss, r.replacement_order_id!, "cancelled", "They have none left");
    const [now] = await w.sql`select status, outcome, replacement_order_id from supplier_disputes where id = ${d.id}`;
    expect(now).toMatchObject({ status: "open", outcome: "", replacement_order_id: null });
  });
  it("on a paid bill leave a credit for the next bill, or money that comes back", async () => {
    const { po, line, charge } = await bought(10, {}),
      bill = await charge();
    await bills.approve(w.boss, bill.id);
    await bills.recordPayment(
      w.boss,
      pv.payment.parse({
        idempotency_key: crypto.randomUUID(),
        bill_id: bill.id,
        amount_minor: 100000,
        method: "Wire",
        reference: "W1",
        paid_on: "2026-02-05",
      }),
    );
    const d = await claim(line, 4, { reason: "quality" }),
      a = await settle(d.id, "credit"),
      r = await bills.decideCredit(w.boss, a.credit_id!, true);
    expect(r.left_minor).toBe(40000);
    const money = {
      idempotency_key: crypto.randomUUID(),
      amount_minor: 15000,
      reference: "BACK-1",
      used_on: "2026-02-10",
    };
    await expect(bills.returnMoney(w.boss, a.credit_id!, { ...money, amount_minor: 50000 })).rejects.toThrow("400");
    await bills.returnMoney(w.boss, a.credit_id!, money);
    await bills.returnMoney(w.boss, a.credit_id!, money);
    const owed = async () => (await reads.supplier(w.boss, po.supplier_id)).free_credits.map((c) => c.free);
    expect(await owed()).toEqual([25000]);
    const next = await bought(10, {}),
      later = await next.charge(),
      approved = await bills.approve(w.boss, later.id);
    expect(approved).toMatchObject({ status: "approved", credited_minor: 25000 });
    expect(await owed()).toEqual([]);
    const events = await w.sql`select amount_minor from financial_events where type = 'supplier.refund.received'`;
    expect(events.map((x) => x.amount_minor)).toEqual([15000]);
  });
});

describe("your own suppliers and drafts", () => {
  it("can be invited later and keep buying", async () => {
    const s = await suppliers.add(w.boss, sv.supplier.parse({ name: "Bidri House", email: "bidri@supplier.test" }));
    expect(s.status).toBe("active");
    await expect(
      suppliers.add(w.boss, sv.supplier.parse({ name: "Copy", email: "bidri@supplier.test" })),
    ).rejects.toThrow("Bidri House");
    const made = await suppliers.reinvite(w.boss, s.id);
    await suppliers.register({
      token: new URL(made.invitation_link).searchParams.get("token")!,
      password: "long-password-1",
      ...sv.supplierProfile.parse({ name: "Bidri House", contact_name: "Asif", phone: "1" }),
    });
    expect(await reads.supplier(w.boss, s.id)).toMatchObject({ status: "active", contact_name: "Asif", portal: true });
    await expect(suppliers.reinvite(w.boss, s.id)).rejects.toThrow("already registered");
  });
  it("are private to the person who started them", async () => {
    const other = await w.staff("buyer@alankara.test", ["procurement"]),
      d = await drafts.start(w.boss, { kind: "supplier", title: "", data: { name: "Half" } });
    await expect(drafts.get(other, d.id)).rejects.toThrow("not found");
    await expect(drafts.save(other, d.id, { title: "", step: 1, data: {} })).rejects.toThrow("not found");
    expect((await drafts.list(other)).length).toBe(0);
    const s = await suppliers.add(w.boss, sv.supplier.parse({ name: "Half", draft_id: d.id }));
    expect((await suppliers.add(w.boss, sv.supplier.parse({ name: "Half", draft_id: d.id }))).id).toBe(s.id);
    await expect(drafts.save(w.boss, d.id, { title: "", step: 1, data: {} })).rejects.toThrow("already finished");
    expect((await drafts.list(w.boss)).some((x) => x.id === d.id)).toBe(false);
  });
});

describe("the work that waits", () => {
  it("is counted exactly as its list shows it", async () => {
    const lists = {
      orders: reads.orders,
      shipments: reads.shipments,
      bills: reads.bills,
      purchase_orders: reads.purchaseOrders,
      suppliers: reads.suppliers,
      proposals: reads.proposals,
      products: reads.products,
    };
    const steps = await reads.nextSteps(w.boss);
    expect(steps.map((s) => s.key)).toEqual(expect.arrayContaining(["products.price", "products.photo"]));
    // Also the kinds with nothing waiting: their list has to be empty.
    for (const { list, needs } of WORK) {
      const { rows, more } = await lists[list](w.boss, { needs });
      expect(more, `${list}.${needs}`).toBe(false);
      expect(rows.length, `${list}.${needs}`).toBe(steps.find((s) => s.key === `${list}.${needs}`)?.count ?? 0);
    }
  });
  it("includes a payment as soon as it is due, and drops it once it is written down", async () => {
    const due = async () => (await reads.nextSteps(w.boss)).find((s) => s.key === "purchase_orders.due")?.count ?? 0;
    const before = await due();
    const s = await suppliers.add(w.boss, sv.supplier.parse({ name: "Kalamkari House" })),
      [v] = await w.sql`select id from variants limit 1`;
    const po = await orders.create(
      w.boss,
      pv.purchaseOrder.parse({
        supplier_id: s.id,
        warehouse_id: w.warehouse.id,
        lines: [{ variant_id: v!.id, quantity: 10, unit_cost_minor: 10000 }],
        terms: [
          { due_when: "confirmed", percent_bp: 3000 },
          { due_when: "inspected", percent_bp: 7000 },
        ],
      }),
    );
    await orders.staffMove(w.boss, po.id, "approved", "");
    await orders.staffMove(w.boss, po.id, "sent", "");
    expect(await due()).toBe(before);
    await orders.supplierMove(w.boss, po.id, "accepted", "");
    expect(await due()).toBe(before + 1);
    expect((await reads.purchaseOrder(w.boss, po.id)).guide.recommendedAction?.key).toBe("advance");
    await bills.recordPayment(
      w.boss,
      pv.payment.parse({
        supplier_id: s.id,
        purchase_order_id: po.id,
        kind: "advance",
        amount_minor: 30000,
        currency: po.currency,
        method: "UPI",
        reference: "ADV-1",
        paid_on: "2026-02-12",
        idempotency_key: crypto.randomUUID(),
      }),
    );
    expect(await due()).toBe(before);
    expect((await reads.purchaseOrder(w.boss, po.id)).guide.recommendedAction?.key).toBe("started");
  });
  it("shows a role only what it can do", async () => {
    const packer = await w.staff("next@alankara.test", ["fulfillment"]);
    expect((await reads.nextSteps(packer)).every((s) => s.list === "orders")).toBe(true);
  });
});
