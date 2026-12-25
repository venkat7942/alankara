import { api } from "@/client/api";
import { one, type Search } from "@/components/ui";
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  open: ["approved", "sent", "accepted", "in_procurement", "ready_to_ship"],
  draft: ["draft"],
  shipped: ["shipped", "partially_received"],
  received: ["received"],
  closed: ["closed", "cancelled", "rejected"],
};
export const orderList = (s: Search) =>
  api.get("/purchase-orders", {
    query: { status: SETS[one(s, "status")], search: one(s, "q"), needs: one(s, "needs"), page: one(s, "page") || "1" },
  });
