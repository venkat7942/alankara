import { Head, Table } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Connections" };
export default async function Connections() {
  await staffPage();
  const d = await api.get("/settings");
  return (
    <div className="stack">
      <Head title="Connections" />
      <Table
        rows={
          [
            ["Shopify", d.connected.shopify, "SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET"],
            [
              "Checkout for the website (Shopify Headless channel)",
              d.connected.checkout,
              "SHOPIFY_STOREFRONT_TOKEN, after Shopify",
            ],
            ["Druthion Books", d.connected.books, "BOOKS_EVENTS_URL, BOOKS_SIGNING_SECRET"],
            ["Shipping labels (Shippo)", d.connected.shipping, "SHIPPO_API_TOKEN"],
            ["Email (Resend)", d.connected.email, "RESEND_API_KEY, EMAIL_FROM"],
            ["Assistant", d.connected.ai, "AI_ENABLED, AI_API_KEY"],
          ] as [string, boolean, string][]
        }
        id={(r) => r[0]}
        empty=""
        columns={[
          { label: "Service", cell: (r) => r[0] },
          {
            label: "Settings",
            cell: (r) =>
              r[1] ? <span className="good">Filled in</span> : <>Not set. Add {r[2]} to the environment.</>,
          },
        ]}
      />
    </div>
  );
}
