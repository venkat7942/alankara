import { api } from "@/client/api";
import { one, type Search } from "@/components/ui";
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  to_ship: ["payment_confirmed", "picking", "packing", "ready_to_ship"],
  picking: ["picking"],
  payment: ["received", "payment_pending"],
  shipped: ["shipped"],
  delivered: ["delivered", "closed"],
  cancelled: ["cancelled"],
};
export const orderList = (s: Search) =>
  api.get("/orders", {
    query: {
      status: SETS[one(s, "status")],
      search: one(s, "q"),
      needs: one(s, "needs"),
      page: one(s, "page") || "1",
      problem: one(s, "problem"),
      day: one(s, "day"),
      from: one(s, "first"),
      to: one(s, "last"),
    },
  });
