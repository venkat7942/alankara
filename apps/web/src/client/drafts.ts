import "server-only";
import { redirect } from "next/navigation";
import { one, type Search } from "@/components/ui";
import { api } from "./api";

const DONE: Record<string, string> = {
  supplier: "/admin/suppliers/",
  purchase_order: "/admin/purchase-orders/",
  quick_purchase: "/admin/purchase-orders/",
  shipment: "/admin/shipments/",
};
/** The unfinished form named in the address. A finished one leads to what it became. */
export async function draftOf(s: Search) {
  const id = one(s, "draft");
  if (!id) return null;
  const d = await api.get("/drafts/:id", { id });
  if (d.result_id) redirect(`${DONE[d.kind]}${d.result_id}`);
  return d;
}
