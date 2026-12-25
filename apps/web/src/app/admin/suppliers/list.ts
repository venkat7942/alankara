import { api } from "@/client/api";
import { one, type Search } from "@/components/ui";
export const supplierList = (s: Search) =>
  api.get("/suppliers", {
    query: { status: one(s, "status"), search: one(s, "q"), needs: one(s, "needs"), page: one(s, "page") || "1" },
  });
