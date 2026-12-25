import { createHash, randomBytes } from "node:crypto";
import { env } from "@/config/env";
import type { SupplierInput, SupplierProfile } from "@/validators/suppliers";
import { createLogin } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import * as common from "@/repositories/common";
import { read, write, type Tx } from "@/repositories/db";
import { SYSTEM, type Actor } from "@alankara/shared/types/actor";
import { conflict, invalid, notFound } from "@/utilities/errors";
import type { Values } from "@alankara/shared/utilities/fields";
import { audit, business, email, requireRole, requireSupplier } from "./common";
import { details } from "./config";
import { finish, madeFrom } from "./drafts";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

async function sendInvitation(tx: Tx, actor: Actor, supplier: base.Row<"suppliers">) {
  const token = randomBytes(32).toString("base64url");
  const row = await base.insert(tx, "supplier_invitations", {
    supplier_id: supplier.id,
    email: supplier.email,
    token_hash: hash(token),
    expires_at: new Date(Date.now() + 14 * 86400_000),
    created_by: actor.userId,
  });
  const link = `${env().APP_URL}/supplier/register?token=${token}`;
  const b = await business(tx);
  await email(
    tx,
    `invite:${row.id}`,
    supplier.email,
    `${b.name} invites you to supply products`,
    [
      `Hello ${supplier.contact_name || supplier.name},`,
      `${b.name} buys products from India and sells them in the USA. We would like to work with ${supplier.name}.`,
      "Use the link below to register, send us your products and prices, and receive purchase orders. It works for 14 days.",
    ],
    { label: "Register as a supplier", url: link },
  );
  await audit(tx, actor, "supplier.invited", "supplier", supplier.id, { email: supplier.email });
  return { supplier_id: supplier.id, invitation_link: link };
}
export function invite(actor: Actor, input: { name: string; email: string; contact_name: string }) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    if (await base.find(tx, "suppliers", { email: input.email }))
      throw conflict("A supplier with this email already exists.");
    return sendInvitation(tx, actor, await base.insert(tx, "suppliers", input));
  });
}
async function emailFree(tx: Tx, address: string, id?: string) {
  const other = address && (await base.find(tx, "suppliers", { email: address }));
  if (other && other.id !== id)
    throw invalid(`${other.name} already uses this email.`, [{ path: "email", message: "Already used" }]);
}
/** A supplier you deal with yourself. No invitation, no portal, ready to buy from. */
export async function addIn(tx: Tx, actor: Actor, { draft_id, details: given, ...input }: SupplierInput) {
  const before = await madeFrom(tx, actor, draft_id);
  if (before) return (await base.find(tx, "suppliers", { id: before }))!;
  await emailFree(tx, input.email);
  const row = await base.insert(tx, "suppliers", {
    ...input,
    status: "active",
    details: await details(tx, "supplier", given ?? {}, {}, given !== undefined),
  });
  await audit(tx, actor, "supplier.added", "supplier", row.id, { name: row.name });
  await finish(tx, draft_id, row.id);
  return row;
}
export function add(actor: Actor, input: SupplierInput) {
  requireRole(actor, "procurement");
  return write(actor, (tx) => addIn(tx, actor, input));
}
export function edit(actor: Actor, id: string, { draft_id, details: given, ...input }: SupplierInput) {
  void draft_id;
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const before = await base.lock(tx, "suppliers", id);
    const login = await base.find(tx, "supplier_users", { supplier_id: id });
    if (login && input.email !== before.email)
      throw invalid("This supplier signs in with this email, so it cannot change here.", [
        { path: "email", message: "Used to sign in" },
      ]);
    await emailFree(tx, input.email, id);
    const row = await base.update(tx, "suppliers", id, {
      ...input,
      ...(given && { details: await details(tx, "supplier", given, before.details as Values) }),
      updated_at: new Date(),
    });
    await audit(tx, actor, "supplier.updated", "supplier", id, {
      changed: Object.keys(input).filter(
        (k) => JSON.stringify(before[k as keyof typeof before]) !== JSON.stringify(input[k as keyof typeof input]),
      ),
    });
    return row;
  });
}
/** Sends a new link, or the first one to a supplier you added yourself. */
export function reinvite(actor: Actor, supplierId: string) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    const supplier = await base.lock(tx, "suppliers", supplierId);
    if (await base.find(tx, "supplier_users", { supplier_id: supplierId }))
      throw conflict("This supplier has already registered.");
    if (!supplier.email) throw invalid("Add the supplier's email first.");
    if (supplier.status === "suspended") throw conflict("This supplier is suspended.");
    for (const old of await base.list(tx, "supplier_invitations", {
      supplier_id: supplierId,
      accepted_at: null,
      revoked_at: null,
    }))
      await base.update(tx, "supplier_invitations", old.id, { revoked_at: new Date() });
    return sendInvitation(tx, actor, supplier);
  });
}
async function openInvitation(tx: Tx, token: string) {
  const row = await base.find(tx, "supplier_invitations", { token_hash: hash(token) });
  if (!row || row.accepted_at || row.revoked_at || row.expires_at < new Date())
    throw invalid("This invitation link is no longer valid. Ask for a new one.");
  return row;
}
export function viewInvitation(token: string) {
  return read(SYSTEM, async (tx) => {
    const invitation = await openInvitation(tx, token);
    const supplier = await base.find(tx, "suppliers", { id: invitation.supplier_id });
    return { email: invitation.email, name: supplier!.name, contact_name: supplier!.contact_name };
  });
}
/** Creates the login and links it to the invited supplier. The emailed token proves the address. */
export async function register(input: { token: string; password: string } & SupplierProfile) {
  const { token, password, ...profile } = input;
  const invitation = await read(SYSTEM, (tx) => openInvitation(tx, token));
  const userId = await createLogin(invitation.email, password);
  const actor: Actor = {
    userId,
    email: invitation.email,
    label: invitation.email,
    roles: [],
    supplierId: invitation.supplier_id,
  };
  return write(actor, async (tx) => {
    const locked = await base.lock(tx, "supplier_invitations", invitation.id);
    if (locked.accepted_at || locked.revoked_at) throw invalid("This invitation was already used.");
    await common.upsertProfile(tx, userId, invitation.email, profile.contact_name);
    await base.insert(tx, "supplier_users", { user_id: userId, supplier_id: invitation.supplier_id });
    await base.update(tx, "supplier_invitations", invitation.id, { accepted_at: new Date() });
    const supplier = await base.lock(tx, "suppliers", invitation.supplier_id);
    if (supplier.status === "invited") {
      await base.setStatus(tx, "suppliers", supplier.id, "registered", "", profile);
      await base.setStatus(tx, "suppliers", supplier.id, "under_review");
    } else await base.update(tx, "suppliers", supplier.id, { ...profile, updated_at: new Date() });
    await audit(tx, actor, "supplier.registered", "supplier", invitation.supplier_id);
    return { registered: true };
  });
}
export function updateProfile(actor: Actor, input: SupplierProfile) {
  const id = requireSupplier(actor);
  return write(actor, async (tx) => {
    const before = await base.lock(tx, "suppliers", id);
    await base.update(tx, "suppliers", id, { ...input, updated_at: new Date() });
    await audit(tx, actor, "supplier.profile_updated", "supplier", id, {
      changed: Object.keys(input).filter(
        (k) => JSON.stringify(before[k as keyof typeof before]) !== JSON.stringify(input[k as keyof typeof input]),
      ),
    });
    return { id };
  });
}
export function decide(actor: Actor, id: string, input: { status: "approved" | "active" | "suspended"; note: string }) {
  requireRole(actor, "procurement");
  return write(actor, async (tx) => {
    await base.lock(tx, "suppliers", id);
    const row = await base.setStatus(tx, "suppliers", id, input.status, input.note);
    await audit(tx, actor, `supplier.${input.status}`, "supplier", id, { note: input.note });
    if (input.status === "approved")
      await email(
        tx,
        `supplier-approved:${id}:${Date.now()}`,
        row.email,
        "Your supplier account is approved",
        ["You can now submit products and receive purchase orders."],
        { label: "Open the supplier portal", url: `${env().APP_URL}/supplier` },
      );
    return { id, status: row.status };
  });
}
export function addNote(actor: Actor, supplierId: string, body: string) {
  requireRole(actor, "procurement");
  return write(actor, (tx) =>
    base.insert(tx, "supplier_notes", { supplier_id: supplierId, body, created_by: actor.userId }),
  );
}
/** Buying from a supplier needs an approved account. */
export async function usable(tx: Tx, supplierId: string) {
  const supplier = await base.find(tx, "suppliers", { id: supplierId });
  if (!supplier) throw notFound("Supplier");
  if (!["approved", "active"].includes(supplier.status))
    throw conflict(`${supplier.name} must be approved before you can buy from them.`);
  return supplier;
}
