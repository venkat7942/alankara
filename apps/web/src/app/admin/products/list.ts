import { api } from "@/client/api";
import { one, type Search } from "@/components/ui";
/** The product list for an address. The record page asks the same question to find Previous and Next. */
export const productList = (s: Search) =>
  api.get("/products", {
    query: {
      search: one(s, "q"),
      needs: one(s, "needs"),
      status: one(s, "status") || "draft,active",
      category: one(s, "category"),
      website: one(s, "website"),
      stock: one(s, "stock"),
      supplier: one(s, "supplier"),
      sort: one(s, "sort"),
      page: one(s, "page") || "1",
    },
  });
