import { route } from "@/middleware/router";
import * as proposals from "@/services/proposals";
import * as sourcing from "@/services/sourcing";
import * as suppliers from "@/services/suppliers";
import * as v from "@/validators/suppliers";
import { z } from "zod";

const f = { flush: true };
const list = [
  route("POST", "/suppliers", ["procurement"], "Add a supplier yourself, without an invitation.", v.supplier, (c) =>
    suppliers.add(c.actor, c.body),
  ),
  route("PUT", "/suppliers/:id", ["procurement"], "Change a supplier's details.", v.supplier, (c) =>
    suppliers.edit(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/suppliers/invitations",
    ["procurement"],
    "Invite a supplier. Returns the registration link and queues the email.",
    v.inviteSupplier,
    (c) => suppliers.invite(c.actor, c.body),
    { flush: true, response: z.object({ supplier_id: z.string(), invitation_link: z.string() }) },
  ),
  route(
    "POST",
    "/suppliers/:id/invitations",
    ["procurement"],
    "Replace an unused invitation with a new link.",
    null,
    (c) => suppliers.reinvite(c.actor, c.params.id!),
    { flush: true, response: z.object({ supplier_id: z.string(), invitation_link: z.string() }) },
  ),
  route(
    "POST",
    "/suppliers/invitations/check",
    "public",
    "Look up an invitation by its token, for the registration form.",
    z.object({ token: z.string().max(200) }),
    (c) => suppliers.viewInvitation(c.body.token),
    { response: z.object({ email: z.string(), name: z.string(), contact_name: z.string() }) },
  ),
  route("POST", "/suppliers/register", "public", "Register with an invitation token.", v.registerSupplier, (c) =>
    suppliers.register(c.body),
  ),
  route("PUT", "/supplier/profile", "supplier", "Update your own supplier profile.", v.supplierProfile, (c) =>
    suppliers.updateProfile(c.actor, c.body),
  ),
  route(
    "POST",
    "/suppliers/:id/status",
    ["procurement"],
    "Approve, activate or suspend a supplier.",
    v.supplierDecision,
    (c) => suppliers.decide(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/suppliers/:id/notes",
    ["procurement"],
    "Add an internal note. Suppliers never see these.",
    z.object({ body: z.string().trim().min(1).max(4000) }),
    (c) => suppliers.addNote(c.actor, c.params.id!, c.body.body),
  ),
  route("POST", "/proposals", "supplier", "Create a product proposal draft.", v.proposal, (c) =>
    proposals.save(c.actor, null, c.body),
  ),
  route("PUT", "/proposals/:id", "supplier", "Edit a draft proposal.", v.proposal, (c) =>
    proposals.save(c.actor, c.params.id!, c.body),
  ),
  route("POST", "/proposals/:id/status", "supplier", "Submit, withdraw or reopen a proposal.", v.proposalMove, (c) =>
    proposals.move(c.actor, c.params.id!, c.body.status),
  ),
  route(
    "POST",
    "/proposals/:id/messages",
    "signed_in",
    "Send a negotiation message, with an optional offer.",
    v.negotiation,
    (c) => proposals.negotiate(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/proposals/:id/decision",
    ["procurement"],
    "Approve into the product master, or reject.",
    v.proposalDecision,
    (c) => proposals.decide(c.actor, c.params.id!, c.body),
  ),
  route(
    "POST",
    "/sourcing-requests",
    ["procurement"],
    "Ask suppliers for quotes.",
    v.sourcingRequest,
    (c) => sourcing.createRequest(c.actor, c.body),
    f,
  ),
  route(
    "POST",
    "/sourcing-requests/:id/close",
    ["procurement"],
    "Close a request without choosing a quote.",
    null,
    (c) => sourcing.closeRequest(c.actor, c.params.id!),
  ),
  route("POST", "/sourcing-requests/:id/quotations", "supplier", "Send or revise your quote.", v.quotation, (c) =>
    sourcing.quote(c.actor, c.params.id!, c.body),
  ),
  route("POST", "/quotations/:id/select", ["procurement"], "Choose a quote and decline the others.", null, (c) =>
    sourcing.selectQuote(c.actor, c.params.id!),
  ),
  route(
    "POST",
    "/requisitions",
    ["procurement", "warehouse", "sales"],
    "Ask for stock to be bought.",
    v.requisition,
    (c) => sourcing.requisition(c.actor, c.body),
  ),
  route(
    "POST",
    "/requisitions/:id/decision",
    ["procurement"],
    "Approve or reject a requisition.",
    z.object({ approve: z.boolean() }),
    (c) => sourcing.decideRequisition(c.actor, c.params.id!, c.body.approve),
  ),
];
export default list;
