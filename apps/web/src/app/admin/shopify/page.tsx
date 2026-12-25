import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import ShopifyState from "@/components/ShopifyState";
import { Head, Status, Table, time } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Shopify" };
export default async function Shopify() {
  const actor = await staffPage(),
    can = actor.roles.some((r) => ["admin", "sales"].includes(r));
  const d = await api.get("/integrations/shopify"),
    on = d.connected;
  return (
    <div className="stack">
      <Head title="Products in Shopify" />
      <ShopifyState {...d} />
      <Table
        rows={d.products}
        id={(p) => p.id}
        empty="No products yet."
        columns={[
          { label: "Product", cell: (p) => <Link href={`/admin/products/${p.id}`}>{p.name}</Link> },
          { label: "Free stock", right: true, cell: (p) => p.available },
          {
            label: "Shopify",
            cell: (p) =>
              p.job_status && p.job_status !== "delivered" ? (
                <>
                  <Status value={p.job_status} />
                  <br />
                  <span className="error">{p.job_error}</span>
                </>
              ) : p.external_id ? (
                `Published, ${time(p.synced_at)}`
              ) : (
                "Not published"
              ),
          },
          {
            label: "Ready?",
            cell: (p) =>
              [p.compliance_status !== "cleared" && "Needs compliance check", p.unpriced && "Needs a price"]
                .filter(Boolean)
                .join(". ") || "Yes",
          },
          {
            label: "",
            cell: (p) =>
              can &&
              on &&
              p.compliance_status === "cleared" &&
              !p.unpriced && (
                <ActionForm
                  path={`/products/${p.id}/publish`}
                  label={p.external_id ? "Update" : "Publish"}
                  done="Queued."
                />
              ),
          },
        ]}
      />
    </div>
  );
}
