import { api } from "@/client/api";
import { one, type Search } from "@/components/ui";
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  moving: ["dispatched", "in_transit", "customs_clearance", "released"],
  preparing: ["preparing"],
  delivered: ["delivered"],
  inspected: ["inspected"],
};
export const shipmentList = (s: Search) =>
  api.get("/shipments", {
    query: { status: SETS[one(s, "status")], search: one(s, "q"), needs: one(s, "needs"), page: one(s, "page") || "1" },
  });
