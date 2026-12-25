import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { one, type Search } from "@/components/ui";
import ProductSteps from "./ProductSteps";

export const metadata = { title: "Edit product" };
export default async function EditProduct({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const actor = await staffPage(),
    { id } = await params,
    s = await searchParams;
  const [first, config, categories, collections, options, settings] = await Promise.all([
    api.get("/products/:id/draft", { id }),
    api.get("/config/:entity", { entity: "product" }),
    api.get("/categories"),
    api.get("/collections"),
    api.get("/options"),
    api.get("/settings"),
  ]);
  return (
    <ProductSteps
      first={first}
      fields={config.fields}
      sections={config.layouts.find((l) => l.kind === "form")?.config.items}
      categories={categories}
      collections={collections}
      units={config.lists.filter((l) => l.list === "unit")}
      bins={options.bins}
      products={options.products.filter((p) => p.id !== id)}
      lowStockAt={settings.business.settings.lowStockAt}
      feeBp={settings.business.settings.channelFeeBp}
      feeFixed={settings.business.settings.channelFeeFixedMinor}
      shipping={settings.business.settings.domesticShippingMinor}
      startAt={one(s, "step")}
      startField={one(s, "field")}
      from={one(s, "from")}
      sells={actor.roles.some((r) => ["admin", "sales"].includes(r))}
    />
  );
}
