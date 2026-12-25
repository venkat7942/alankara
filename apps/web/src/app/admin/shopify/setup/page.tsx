import ActionForm from "@/components/ActionForm";
import { options } from "@/components/options";
import ShopifyState from "@/components/ShopifyState";
import { Head, Table } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Shopify setup" };
const JOBS: [string, string][] = [
  ["webhooks", "Handle received messages"],
  ["shopify", "Send waiting changes"],
  ["orders", "Import orders from the last 3 days"],
  ["inventory", "Compare stock"],
  ["payouts", "Import payouts"],
];
export default async function Setup() {
  const actor = await staffPage(),
    can = actor.roles.some((r) => ["admin", "sales"].includes(r));
  const d = await api.get("/integrations/shopify"),
    locations = d.shop && "locations" in d.shop ? d.shop.locations : [];
  return (
    <div className="stack">
      <Head title="Setup" />
      <ShopifyState {...d} />
      {d.connected && can && (
        <>
          <Table
            rows={d.warehouses}
            id={(w) => w.id}
            empty="Add a warehouse in Settings."
            columns={[
              { label: "Warehouse", cell: (w) => w.name },
              {
                label: "Shopify location",
                cell: (w) => {
                  const link = d.links.find((l) => l.internal_id === w.id);
                  return (
                    <div className="stack tight">
                      {link ? (
                        (locations.find((l) => l.id === link.external_id)?.name ?? link.external_id)
                      ) : (
                        <span className="error">Not linked</span>
                      )}
                      {locations.length > 0 && (
                        <ActionForm
                          path="/integrations/shopify/locations"
                          label={link ? "Change" : "Link"}
                          body={{ warehouse_id: w.id }}
                          fields={[
                            {
                              name: "location_id",
                              label: "Location",
                              type: "select",
                              options: options(
                                locations,
                                (l) => l.id,
                                (l) => l.name,
                              ),
                              value: link?.external_id,
                              required: true,
                            },
                          ]}
                        />
                      )}
                    </div>
                  );
                },
              },
            ]}
          />
          <div className="row">
            <ActionForm
              path="/integrations/shopify/webhooks"
              label="Turn on order messages"
              tone="plain"
              done="Shopify will now tell Alankara about orders."
            />
            {JOBS.map(([job, label]) => (
              <ActionForm
                key={job}
                path="/integrations/jobs"
                label={label}
                tone="plain"
                body={{ job }}
                done="Finished. See Messages."
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
