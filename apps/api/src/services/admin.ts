import { env } from "@/config/env";
import { createLogin, downloadUrls, passwordToken, removeFile, stored, uploadUrl } from "@/integrations/supabase-admin";
import { settingsSchema } from "@alankara/shared/dto/settings";
import * as base from "@/repositories/base";
import * as common from "@/repositories/common";
import { ask, read, write } from "@/repositories/db";
import type { BusinessInput, ProductInput, VariantInput } from "@/validators/admin";
import { ROLES, SYSTEM, type Actor, type Role } from "@alankara/shared/types/actor";
import { conflict, forbidden, invalid, notFound } from "@/utilities/errors";
import { resync } from "./costing";
import { audit, business, email, requireOwnerOr, requireRole, requireStaff, today } from "./common";

/** API clients have a hidden user with an address that cannot exist. It is no person: nobody edits it as staff. */
export const CLIENT_EMAILS = "@api.invalid";
export async function loadActor(userId: string, emailAddress: string): Promise<Actor | null> {
  const row = await ask((tx) => common.actorRow(tx, userId));
  if (!row?.active) return null;
  return {
    userId,
    email: row.email || emailAddress,
    label: row.full_name || row.email,
    roles: row.roles.filter((r): r is Role => (ROLES as readonly string[]).includes(r)),
    supplierId: row.supplier_id,
  };
}
export function saveBusiness(actor: Actor, input: BusinessInput | Pick<BusinessInput, "settings">) {
  requireRole(actor);
  return write(actor, async (tx) => {
    const before = await business(tx);
    const { settings, ...profile } = input;
    const after = settingsSchema.parse({ ...before.settings, ...settings });
    await common.setBusiness(tx, { ...profile, settings: after });
    await audit(tx, actor, "settings.changed", "business", before.id, { before: before.settings, after });
    return { ok: true };
  });
}
export function saveRate(actor: Actor, input: { currency: string; rate_date: string; usd_per_unit: string }) {
  requireRole(actor, "finance", "procurement");
  if (input.rate_date > today()) throw invalid("Use today's date or an earlier one.");
  return write(actor, async (tx) => {
    await common.upsertRate(tx, input.currency, input.rate_date, input.usd_per_unit, actor.userId);
    await audit(tx, actor, "exchange_rate.set", "currency", input.currency, input);
    return input;
  });
}
export function saveCurrency(actor: Actor, input: { code: string; name: string }) {
  requireRole(actor, "finance");
  return write(actor, async (tx) => {
    await common.setCurrency(tx, input.code, input.name, true);
    await audit(tx, actor, "currency.added", "currency", input.code);
    return input;
  });
}
export function saveWarehouse(
  actor: Actor,
  input: { code: string; name: string; address: object; is_default: boolean },
) {
  requireRole(actor, "warehouse");
  return write(actor, async (tx) => {
    const first = !(await base.find(tx, "warehouses", { is_default: true }));
    if (input.is_default && !first) await common.clearDefaultWarehouse(tx);
    const w = await base.insert(tx, "warehouses", { ...input, is_default: input.is_default || first });
    await base.insert(tx, "bins", { warehouse_id: w.id, code: "MAIN" });
    await audit(tx, actor, "warehouse.added", "warehouse", w.id, { code: w.code });
    return w;
  });
}
export function saveBin(actor: Actor, input: { warehouse_id: string; rack: string; code: string }) {
  requireRole(actor, "warehouse");
  return write(actor, async (tx) => {
    const b = await base.insert(tx, "bins", input);
    await audit(tx, actor, "bin.added", "warehouse", input.warehouse_id, { code: input.code });
    return b;
  });
}

/** Adds a person and gives back a link they use to choose a password. */
export async function inviteStaff(actor: Actor, input: { email: string; full_name: string; roles: Role[] }) {
  requireRole(actor);
  if (input.email.endsWith(CLIENT_EMAILS)) throw invalid("Enter the email address of a person.");
  let userId: string;
  const known = await read(SYSTEM, (tx) => base.find(tx, "profiles", { email: input.email }));
  if (known) {
    if (await read(SYSTEM, (tx) => base.find(tx, "supplier_users", { user_id: known.user_id })))
      throw conflict("This email belongs to a supplier login.");
    userId = known.user_id;
  } else userId = await createLogin(input.email);
  const token = await passwordToken(input.email);
  const link = `${env().APP_URL}/password?token=${token}`;
  await write(actor, async (tx) => {
    await common.upsertProfile(tx, userId, input.email, input.full_name);
    await common.replaceRoles(tx, userId, input.roles, actor.userId);
    await email(
      tx,
      `staff:${userId}:${Date.now()}`,
      input.email,
      "Your Alankara account",
      [`${actor.label} gave you access to Alankara.`],
      { label: "Choose a password", url: link },
    );
    await audit(tx, actor, "staff.invited", "user", userId, { email: input.email, roles: input.roles });
  });
  return { user_id: userId, password_link: link };
}
export function changeStaff(actor: Actor, userId: string, input: { roles: Role[]; active: boolean }) {
  requireRole(actor);
  return write(actor, async (tx) => {
    const before = await common.actorRow(tx, userId);
    if (!before || before.email.endsWith(CLIENT_EMAILS)) throw notFound("Person");
    if (
      (!input.active || !input.roles.includes("admin")) &&
      before.roles.includes("admin") &&
      !(await common.otherAdmins(tx, userId))
    )
      throw conflict("Keep at least one active administrator.");
    await common.replaceRoles(tx, userId, input.roles, actor.userId);
    await common.setProfileActive(tx, userId, input.active);
    await audit(tx, actor, "staff.changed", "user", userId, {
      before: before.roles,
      after: input.roles,
      active: input.active,
    });
    return { user_id: userId };
  });
}
/** Always answers the same, so nobody can learn which emails have accounts. */
export async function forgotPassword(address: string) {
  const known = await read(SYSTEM, (tx) => base.find(tx, "profiles", { email: address }));
  if (known?.active && !address.endsWith(CLIENT_EMAILS)) {
    const token = await passwordToken(address);
    if (token)
      await write(SYSTEM, (tx) =>
        email(
          tx,
          `password:${known.user_id}:${Math.floor(Date.now() / 300_000)}`,
          address,
          "Choose a new password",
          ["Someone asked to reset the password for this email. If it was not you, ignore this message."],
          { label: "Choose a new password", url: `${env().APP_URL}/password?token=${token}` },
        ),
      );
  }
  return { sent: true };
}

export function saveProduct(actor: Actor, id: string | null, input: ProductInput) {
  requireRole(actor, "sales", "procurement");
  return write(actor, async (tx) => {
    const before = id ? await base.lock(tx, "products", id) : null;
    if (input.compliance_status !== (before?.compliance_status ?? "pending")) requireRole(actor, "procurement");
    const row = id
      ? await base.update(tx, "products", id, { ...input, updated_at: new Date() })
      : await base.insert(tx, "products", input);
    await audit(tx, actor, id ? "product.updated" : "product.created", "product", row.id, {
      name: row.name,
      status: row.status,
      compliance: row.compliance_status,
    });
    if (id) await resync(tx, id);
    return row;
  });
}
export function saveVariant(actor: Actor, productId: string, variantId: string | null, input: VariantInput) {
  requireRole(actor, "sales", "procurement", "warehouse");
  return write(actor, async (tx) => {
    await base.lock(tx, "products", productId);
    if (variantId && (await base.lock(tx, "variants", variantId)).product_id !== productId) throw notFound("Variant");
    const row = variantId
      ? await base.update(tx, "variants", variantId, input)
      : await base.insert(tx, "variants", { ...input, product_id: productId });
    await audit(tx, actor, variantId ? "variant.updated" : "variant.created", "product", productId, { sku: row.sku });
    return row;
  });
}

const STAFF_OWNERS = {
  product: ["sales", "procurement"],
  supplier: ["procurement"],
  shipment: ["procurement", "warehouse"],
  supplier_bill: ["finance", "procurement"],
  proposal: ["procurement"],
  purchase_order: ["procurement"],
  order: ["sales", "fulfillment"],
  receipt: ["warehouse"],
  site: ["sales"],
  draft: ["procurement", "warehouse"],
  conversation: ["procurement", "warehouse", "sales", "fulfillment", "finance"],
} as const satisfies Record<string, readonly Role[]>;
export type OwnerType = keyof typeof STAFF_OWNERS;
export const OWNER_TYPES = Object.keys(STAFF_OWNERS) as [OwnerType, ...OwnerType[]];
const TABLE = {
  product: "products",
  supplier: "suppliers",
  shipment: "shipments",
  supplier_bill: "supplier_bills",
  proposal: "proposals",
  purchase_order: "purchase_orders",
  order: "orders",
  receipt: "receipts",
  site: "businesses",
  draft: "drafts",
  conversation: "assistant_conversations",
} as const;
/** Step 1 of an upload: checks permission and gives a one-time address to send the file to. */
export async function startUpload(
  actor: Actor,
  input: { owner_type: OwnerType; owner_id: string; kind: string; filename: string; mime: string; size_bytes: number },
) {
  const row = await write(actor, async (tx) => {
    const owner = await base.find(tx, TABLE[input.owner_type], { id: input.owner_id });
    if (!owner || ("user_id" in owner && owner.user_id !== actor.userId)) throw notFound("That record");
    const supplierId =
      input.owner_type === "supplier" ? owner.id : "supplier_id" in owner ? (owner.supplier_id as string) : null;
    if (actor.supplierId && !supplierId) throw forbidden();
    if (supplierId) requireOwnerOr(actor, supplierId, ...STAFF_OWNERS[input.owner_type]);
    else requireRole(actor, ...STAFF_OWNERS[input.owner_type]);
    const extension = /\.([a-z0-9]{2,5})$/i.exec(input.filename)?.[1]?.toLowerCase() ?? "bin";
    return base.insert(tx, "documents", {
      ...input,
      supplier_id: supplierId,
      supplier_visible: Boolean(actor.supplierId),
      path: `${supplierId ? `supplier/${supplierId}` : "internal"}/${crypto.randomUUID()}.${extension}`,
      uploaded_by: actor.userId,
    });
  });
  return { document_id: row.id, upload: await uploadUrl(row.path) };
}
/** Step 2: confirms the file really arrived before anything relies on it. */
export async function finishUpload(actor: Actor, id: string) {
  const doc = await read(SYSTEM, (tx) => base.find(tx, "documents", { id }));
  if (!doc || doc.uploaded_by !== actor.userId) throw notFound("Document");
  const file = await stored(doc.path);
  if (!file) throw conflict("The file has not arrived yet. Upload it again.");
  return write(actor, async (tx) => {
    await audit(tx, actor, "document.uploaded", doc.owner_type, doc.owner_id, {
      kind: doc.kind,
      filename: doc.filename,
    });
    return base.update(tx, "documents", id, { uploaded: true });
  });
}
/** The database decides who may see the document; then a link is made that works for ten minutes. */
export async function openDocument(actor: Actor, id: string) {
  const doc = await read(actor, (tx) => base.find(tx, "documents", { id, uploaded: true }));
  if (!doc) throw notFound("Document");
  const url = (await downloadUrls([doc.path]))[doc.path];
  if (!url) throw conflict("The file could not be opened. Try again in a minute.");
  return url;
}
export async function deleteDocument(actor: Actor, id: string) {
  const doc = await read(actor, (tx) => base.find(tx, "documents", { id }));
  if (!doc) throw notFound("Document");
  if (
    actor.supplierId
      ? doc.uploaded_by !== actor.userId
      : !actor.roles.includes("admin") && doc.uploaded_by !== actor.userId
  )
    throw forbidden();
  if (actor.supplierId && doc.owner_type === "shipment") {
    const s = await read(actor, (tx) => base.find(tx, "shipments", { id: doc.owner_id }));
    if (s && s.status !== "preparing") throw conflict("Documents of a dispatched shipment stay on file.");
  }
  await write(actor, async (tx) => {
    await base.lock(tx, "documents", id);
    await base.remove(tx, "documents", id);
    await audit(tx, actor, "document.deleted", doc.owner_type, doc.owner_id, {
      kind: doc.kind,
      filename: doc.filename,
    });
  });
  await removeFile(doc.path);
  return { deleted: true };
}
export const photoLinks = (paths: string[]) => downloadUrls(paths, 3600);
export { requireStaff };
