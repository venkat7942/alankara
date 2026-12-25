import postgres from "postgres";
import { database } from "@/repositories/db";
import { loadActor } from "@/services/admin";
import * as admin from "@/services/admin";
import * as bills from "@/services/bills";
import * as orders from "@/services/purchase-orders";
import * as proposals from "@/services/proposals";
import * as shipments from "@/services/shipments";
import * as suppliers from "@/services/suppliers";
import { ROLES, type Actor, type Role } from "@alankara/shared/types/actor";
import * as v from "@/validators/suppliers";
import * as pv from "@/validators/purchasing";
import { freshDatabase } from "./database";
import { Providers, SECRET, SHOP } from "./providers";

export async function world(name: string) {
  const url = await freshDatabase(name),
    providers = await new Providers().start();
  Object.assign(process.env, {
    DATABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_URL: providers.url,
    SUPABASE_SECRET_KEY: "sb_secret_test_key",
    APP_URL: "http://localhost:3000",
    API_URL: "http://localhost:4000",
    SHOPIFY_SHOP: SHOP,
    SHOPIFY_CLIENT_ID: "id",
    SHOPIFY_CLIENT_SECRET: SECRET,
    SHOPIFY_STOREFRONT_TOKEN: "storefront-test",
    BOOKS_EVENTS_URL: "https://books.invalid",
    BOOKS_SIGNING_SECRET: "books-secret",
    SHIPPO_API_TOKEN: "shippo_test",
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "a@b.co",
    CRON_SECRET: "cron-secret-for-tests",
    AI_ENABLED: "true",
    AI_API_KEY: "sk-ai-test",
    TEST_PROVIDER_URL: providers.url,
  });
  const sql = postgres(url, {
    max: 5,
    onnotice: () => {},
    types: { bigint: { to: 20, from: [20], parse: Number, serialize: String } },
  });
  providers.createUserHook = async (id, email) => {
    await sql`insert into auth.users (id, email) values (${id}, ${email})`;
  };
  const staff = async (email: string, roles: Role[]): Promise<Actor> => {
    const [u] = await sql`insert into auth.users (email) values (${email}) returning id`;
    await sql`insert into profiles (user_id, email, full_name) values (${u!.id}, ${email}, ${email})`;
    for (const r of roles) await sql`insert into staff_roles (user_id, role) values (${u!.id}, ${r})`;
    return (await loadActor(u!.id, email))!;
  };
  const boss = await staff("owner@alankara.test", ["admin"]);
  const warehouse = await admin.saveWarehouse(boss, {
    code: "PHX",
    name: "Phoenix warehouse",
    address: { line1: "1 Main St", city: "Phoenix", state: "AZ", postal_code: "85001", country: "US" },
    is_default: true,
  });
  const [bin] = await sql`select id from bins where warehouse_id = ${warehouse.id}`;
  await admin.saveRate(boss, { currency: "INR", rate_date: "2026-01-01", usd_per_unit: "0.012" });
  const supplier = async (email: string, name = "Hyderabad Handicrafts"): Promise<Actor> => {
    const made = await suppliers.invite(boss, { name, email, contact_name: "Ravi" });
    await suppliers.register({
      token: new URL(made.invitation_link).searchParams.get("token")!,
      password: "long-password-1",
      ...v.supplierProfile.parse({ name, contact_name: "Ravi", phone: "+91 40 5550100" }),
    });
    await suppliers.decide(boss, made.supplier_id, { status: "approved", note: "" });
    const [u] = await sql`select user_id from supplier_users where supplier_id = ${made.supplier_id}`;
    return (await loadActor(u!.user_id, email))!;
  };
  /** An approved product from a supplier, ready to order. */
  const product = async (s: Actor, sku: string, unit = 35000, more: object = {}) => {
    const p = await proposals.save(
      s,
      null,
      v.proposal.parse({
        name: `Product ${sku}`,
        category: "Handicrafts",
        unit_cost_minor: unit,
        moq: 10,
        weight_g: 300,
        ...more,
      }),
    );
    await proposals.move(s, p.id, "submitted");
    const d = await proposals.decide(boss, p.id, { approve: true, note: "", sku });
    const [variant] = await sql`select * from variants where product_id = ${d.product_id!}`;
    return variant as unknown as { id: string; product_id: string; sku: string };
  };
  const doc = (owner: string, kind: string) =>
    sql`insert into documents (owner_type, owner_id, kind, filename, mime, size_bytes, path, uploaded) values ('shipment', ${owner}, ${kind}, 'x.pdf', 'application/pdf', 10, ${crypto.randomUUID()}, true)`;
  /** Order through to a delivered shipment. */
  const delivered = async (
    s: Actor,
    lines: { variant_id: string; quantity: number; unit_cost_minor: number }[],
    shipQuantity?: number,
  ) => {
    const po = await orders.create(
      boss,
      pv.purchaseOrder.parse({ supplier_id: s.supplierId, warehouse_id: warehouse.id, advance_bp: 3000, lines }),
    );
    await orders.staffMove(boss, po.id, "approved", "");
    await orders.staffMove(boss, po.id, "sent", "");
    for (const step of ["accepted", "in_procurement", "ready_to_ship"] as const)
      await orders.supplierMove(s, po.id, step, "");
    const shipment = await sendShipment(s, po.id, shipQuantity);
    return { po, shipment };
  };
  const sendShipment = async (s: Actor, poId: string, quantity?: number) => {
    const left =
      await sql`select id, quantity - shipped as n from po_lines where purchase_order_id = ${poId} and shipped < quantity`;
    const h = await shipments.create(
      s,
      pv.shipment.parse({
        carrier: "DHL",
        tracking_number: `T${Math.random()}`,
        lines: left.map((l) => ({ po_line_id: l.id, quantity: quantity ?? l.n })),
      }),
    );
    await doc(h.id, "commercial_invoice");
    await doc(h.id, "packing_list");
    await shipments.move(s, h.id, "dispatched", "");
    await shipments.move(s, h.id, "in_transit", "");
    await shipments.reviewCompliance(boss, h.id, { status: "cleared", notes: "ok" });
    await shipments.move(boss, h.id, "customs_clearance", "");
    await shipments.move(boss, h.id, "released", "");
    await shipments.move(boss, h.id, "delivered", "");
    return h;
  };
  const lineOf = async (shipmentId: string) =>
    (await sql`select id from shipment_lines where shipment_id = ${shipmentId} order by id`).map((r) => r.id as string);
  const stop = async () => {
    await sql.end();
    await database().end();
    providers.stop();
  };
  return {
    sql,
    providers,
    boss,
    staff,
    supplier,
    product,
    delivered,
    sendShipment,
    lineOf,
    warehouse,
    bin: bin!.id as string,
    bills,
    stop,
    ROLES,
  };
}
export type World = Awaited<ReturnType<typeof world>>;
