import { api } from "@/client/api";
import { one, type Search } from "@/components/ui";
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  waiting: ["submitted", "matched", "on_hold"],
  owed: ["approved", "partially_paid"],
  paid: ["paid"],
};
export const billList = (s: Search) =>
  api.get("/supplier-bills", {
    query: { status: SETS[one(s, "status")], search: one(s, "q"), needs: one(s, "needs"), page: one(s, "page") || "1" },
  });
