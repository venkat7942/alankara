import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import * as base from "@/repositories/base";
import * as views from "@/repositories/views";
import { read } from "@/repositories/db";
import type { Address } from "@/integrations/types";
import type { Actor } from "@alankara/shared/types/actor";
import { localDay } from "@alankara/shared/utilities/dates";
import { conflict, notFound } from "@/utilities/errors";
import { formatMoney } from "@alankara/shared/utilities/money";
import { business, requireRole } from "./common";

type Column = { label: string; width: number; right?: boolean };
const INK = rgb(0.13, 0.08, 0.16),
  SOFT = rgb(0.42, 0.36, 0.44),
  LINE = rgb(0.82, 0.84, 0.8);
class Sheet {
  private page!: PDFPage;
  private y = 0;
  private constructor(
    private pdf: PDFDocument,
    private plain: PDFFont,
    private bold: PDFFont,
    private known: Set<number>,
  ) {
    this.add();
  }
  static async open(title: string) {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    pdf.setTitle(title);
    const file = (n: string) => readFile(path.join(process.cwd(), "assets", n));
    const plain = await pdf.embedFont(await file("DejaVuSans.ttf"), { subset: true });
    return new Sheet(
      pdf,
      plain,
      await pdf.embedFont(await file("DejaVuSans-Bold.ttf"), { subset: true }),
      new Set(plain.getCharacterSet()),
    );
  }
  private add() {
    this.page = this.pdf.addPage([612, 792]);
    this.y = 738;
  }
  private room(h: number) {
    if (this.y - h < 54) this.add();
  }
  /** Letters the font does not have are shown as a box, so a missing name is noticed instead of silently dropped. */
  private safe(s: string) {
    return [...s.replace(/[\r\t]/g, " ")]
      .map((c) => (c === "\n" || this.known.has(c.codePointAt(0)!) ? c : "□"))
      .join("");
  }
  private wrap(s: string, width: number, size: number, font: PDFFont) {
    const out: string[] = [];
    for (const para of this.safe(s).split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(next, size) > width) {
          out.push(line);
          line = word;
        } else line = next;
      }
      out.push(line);
    }
    return out;
  }
  text(s: string, o: { size?: number; bold?: boolean; soft?: boolean; gap?: number } = {}) {
    const size = o.size ?? 10,
      font = o.bold ? this.bold : this.plain;
    for (const line of this.wrap(s, 504, size, font)) {
      this.room(size * 1.5);
      this.page.drawText(line, { x: 54, y: this.y, size, font, color: o.soft ? SOFT : INK });
      this.y -= size * 1.5;
    }
    this.y -= o.gap ?? 0;
  }
  columns(blocks: { title: string; body: string }[]) {
    const width = 504 / blocks.length;
    let low = this.y;
    this.room(90);
    blocks.forEach((b, i) => {
      let y = this.y;
      this.page.drawText(this.safe(b.title), { x: 54 + i * width, y, size: 9, font: this.plain, color: SOFT });
      y -= 15;
      for (const l of this.wrap(b.body, width - 12, 10, this.plain)) {
        this.page.drawText(l, { x: 54 + i * width, y, size: 10, font: this.plain, color: INK });
        y -= 14;
      }
      low = Math.min(low, y);
    });
    this.y = low - 14;
  }
  table(columns: Column[], rows: string[][]) {
    const row = (cells: string[], bold: boolean) => {
      const font = bold ? this.bold : this.plain,
        wrapped = cells.map((c, i) => this.wrap(c, columns[i]!.width - 8, 9, font)),
        h = Math.max(...wrapped.map((w) => w.length)) * 12 + 8;
      this.room(h);
      let x = 54;
      wrapped.forEach((lines, i) => {
        const c = columns[i]!;
        lines.forEach((l, n) =>
          this.page.drawText(l, {
            x: c.right ? x + c.width - 4 - font.widthOfTextAtSize(l, 9) : x,
            y: this.y - n * 12,
            size: 9,
            font,
            color: INK,
          }),
        );
        x += c.width;
      });
      this.y -= h;
      this.page.drawLine({
        start: { x: 54, y: this.y + 12 },
        end: { x: 558, y: this.y + 12 },
        thickness: 0.6,
        color: LINE,
      });
    };
    row(
      columns.map((c) => c.label),
      true,
    );
    rows.forEach((r) => row(r, false));
    this.y -= 6;
  }
  totals(rows: [string, string][]) {
    rows.forEach(([a, b], i) => {
      const last = i === rows.length - 1,
        font = last ? this.bold : this.plain;
      this.room(18);
      this.page.drawText(a, { x: 360, y: this.y, size: 10, font, color: INK });
      this.page.drawText(this.safe(b), {
        x: 554 - font.widthOfTextAtSize(this.safe(b), 10),
        y: this.y,
        size: 10,
        font,
        color: INK,
      });
      this.y -= 16;
    });
    this.y -= 10;
  }
  bytes() {
    return this.pdf.save();
  }
}
const lines = (a: Address | Record<string, string>) =>
  [a.name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(", "), a.country]
    .filter(Boolean)
    .join("\n");
export type Pdf = { filename: string; bytes: Uint8Array };

export function purchaseOrderPdf(actor: Actor, id: string): Promise<Pdf> {
  return read(actor, async (tx) => {
    const po = await base.find(tx, "purchase_orders", { id });
    if (!po) throw notFound("Purchase order");
    const poLines = await base.list(tx, "po_lines", { purchase_order_id: id }, "description");
    const supplier = (await base.find(tx, "suppliers", { id: po.supplier_id }))!;
    return { po, poLines, supplier };
  }).then(async ({ po, poLines, supplier }) => {
    // Business name and delivery address are not supplier-readable rows, so they are read separately and only printed.
    const { b, w } = await read({ ...actor, system: true }, async (tx) => ({
      b: await business(tx),
      w: (await base.find(tx, "warehouses", { id: po.warehouse_id }))!,
    }));
    const s = await Sheet.open(`Purchase order ${po.number}`),
      m = (n: number) => formatMoney(n, po.currency);
    s.text(b.name, { size: 12, bold: true, gap: 8 });
    s.text(`Purchase order ${po.number}`, { size: 18, bold: true, gap: 8 });
    s.columns([
      {
        title: "Supplier",
        body: `${supplier.legal_name || supplier.name}\n${lines(supplier.address)}\n${supplier.email}`,
      },
      { title: "Deliver to", body: `${w.name}\n${lines(w.address)}` },
      {
        title: "Details",
        body: `Date ${localDay(po.created_at)}\nShip by ${po.expected_ship_date ?? "to be agreed"}\nCurrency ${po.currency}\nAdvance ${po.advance_bp / 100}%`,
      },
    ]);
    s.table(
      [
        { label: "Item", width: 220 },
        { label: "Your code", width: 84 },
        { label: "Qty", width: 50, right: true },
        { label: "Unit cost", width: 70, right: true },
        { label: "Amount", width: 80, right: true },
      ],
      poLines.map((l) => [
        l.description,
        l.supplier_sku,
        String(l.quantity),
        m(l.unit_cost_minor),
        m(l.quantity * l.unit_cost_minor),
      ]),
    );
    const tax = po.tax_cost_minor + po.tax_recoverable_minor;
    s.totals([
      ...(tax
        ? ([
            ["Goods", m(poLines.reduce((n, l) => n + l.quantity * l.unit_cost_minor, 0))],
            ["Tax", m(tax)],
          ] as [string, string][])
        : []),
      ["Total", m(po.total_minor)],
    ]);
    if (po.kind === "replacement") s.text("Free replacement. Nothing is to be paid.", { gap: 6 });
    if (po.incoterm) s.text(`Delivery terms: ${po.incoterm}`, { gap: 6 });
    if (po.payment_terms) s.text(`Payment terms: ${po.payment_terms}`, { gap: 6 });
    if (po.notes) s.text(po.notes, { gap: 6 });
    if (["draft", "approved"].includes(po.status)) s.text("Not sent yet. This copy is not an order.", { bold: true });
    return { filename: `${po.number}.pdf`, bytes: await s.bytes() };
  });
}
const orderData = (actor: Actor, id: string) =>
  read(actor, async (tx) => {
    const order = await base.find(tx, "orders", { id });
    if (!order) throw notFound("Order");
    return {
      order,
      items: await views.orderLines(tx, id),
      customer: await base.find(tx, "customers", { id: order.customer_id }),
      b: await business(tx),
      parcels: await views.parcels(tx, id),
    };
  });
export async function invoicePdf(actor: Actor, id: string): Promise<Pdf> {
  requireRole(actor, "sales", "fulfillment", "finance", "auditor");
  const { order, items, customer, b } = await orderData(actor, id);
  if (!order.invoice_number) throw conflict("An invoice is made when the payment is confirmed.");
  const s = await Sheet.open(`Invoice ${order.invoice_number}`),
    m = (n: number) => formatMoney(n, order.currency);
  s.text(b.legal_name || b.name, { size: 12, bold: true, gap: 8 });
  s.text(`Invoice ${order.invoice_number}`, { size: 18, bold: true, gap: 8 });
  s.columns([
    { title: "From", body: `${lines(b.address)}\n${b.email}` },
    { title: "Bill and ship to", body: `${lines(order.shipping_address)}\n${customer?.email ?? ""}` },
    {
      title: "Details",
      body: `Order ${order.external_name || order.number}\nDate ${localDay(order.placed_at)}\nPayment ${order.payment_status.replaceAll("_", " ")}`,
    },
  ]);
  s.table(
    [
      { label: "Item", width: 270 },
      { label: "Qty", width: 54, right: true },
      { label: "Price", width: 80, right: true },
      { label: "Amount", width: 100, right: true },
    ],
    items.map((l) => [
      `${l.title}${l.sku ? `\n${l.sku}` : ""}`,
      String(l.quantity),
      m(l.unit_price_minor),
      m(l.quantity * l.unit_price_minor),
    ]),
  );
  const goods = items.reduce((n, l) => n + l.quantity * l.unit_price_minor, 0),
    off = items.reduce((n, l) => n + l.discount_minor, 0);
  s.totals([
    ["Items", m(goods)],
    ...(off ? ([["Discount", `-${m(off)}`]] as [string, string][]) : []),
    ["Shipping", m(order.shipping_minor)],
    ["Tax", m(order.tax_minor)],
    ["Total", m(order.total_minor)],
  ]);
  if (order.refunded_minor) s.text(`Refunded: ${m(order.refunded_minor)}`);
  return { filename: `${order.invoice_number}.pdf`, bytes: await s.bytes() };
}
export async function packingSlipPdf(actor: Actor, orderId: string, fulfillmentId: string): Promise<Pdf> {
  requireRole(actor, "fulfillment", "sales");
  const { order, b, parcels } = await orderData(actor, orderId);
  const p = parcels.find((x) => x.id === fulfillmentId);
  if (!p) throw notFound("Parcel");
  const s = await Sheet.open(`Packing slip ${p.number}`);
  s.text(b.name, { size: 12, bold: true, gap: 8 });
  s.text(`Packing slip ${p.number}`, { size: 18, bold: true, gap: 8 });
  s.columns([
    { title: "Ship to", body: lines(order.shipping_address) },
    { title: "Order", body: `${order.external_name || order.number}\n${localDay(order.placed_at)}` },
  ]);
  s.table(
    [
      { label: "Item", width: 330 },
      { label: "SKU", width: 114 },
      { label: "Qty", width: 60, right: true },
    ],
    p.lines.map((l) => [l.title, l.sku, String(l.quantity)]),
  );
  return { filename: `${p.number}.pdf`, bytes: await s.bytes() };
}
export async function pickListPdf(actor: Actor, orderIds: string[]): Promise<Pdf> {
  requireRole(actor, "fulfillment", "warehouse", "sales");
  const rows = await read(actor, (tx) => views.pickList(tx, orderIds));
  const s = await Sheet.open("Picking list");
  s.text("Picking list", { size: 18, bold: true });
  s.text(`${new Set(rows.map((r) => r.order_number)).size} orders, ${rows.reduce((n, r) => n + r.quantity, 0)} units`, {
    soft: true,
    gap: 8,
  });
  s.table(
    [
      { label: "Bin (in stock)", width: 120 },
      { label: "Item", width: 190 },
      { label: "SKU", width: 90 },
      { label: "Order", width: 60 },
      { label: "Qty", width: 44, right: true },
    ],
    rows.map((r) => [r.bins ?? "No stock", r.title, r.sku, r.order_number, String(r.quantity)]),
  );
  return { filename: "picking-list.pdf", bytes: await s.bytes() };
}
const cell = (v: unknown) => {
  let s = v instanceof Date ? v.toISOString() : String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d. ]+$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export const csv = (header: string[], rows: unknown[][]) =>
  "\ufeff" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
