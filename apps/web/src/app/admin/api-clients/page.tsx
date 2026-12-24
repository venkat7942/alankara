import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { day, Head, Status, Table, time, words } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { ROLES } from "@alankara/shared/types/actor";
const expired = (c: { expires_at: string | null }) => c.expires_at !== null && new Date(c.expires_at) <= new Date();
export const metadata = { title: "API clients" };
export default async function ApiClients() {
  const actor = await staffPage(),
    admin = actor.roles.includes("admin"),
    { clients, scopes } = await api.get("/api-clients");
  return (
    <div className="stack wide">
      <Head title="API clients">
        <Link className="btn plain" href="/admin/api-docs">
          API reference
        </Link>
      </Head>
      <p>
        Other systems connect with a key. A key works only for the scopes and roles you choose. It can never move money,
        set prices, let suppliers in or change people and settings.
      </p>
      {admin && (
        <ActionForm
          path="/api-clients"
          label="Add a client"
          submit="Make the key"
          show="key"
          done="Copy this key now. It is shown only once:"
          fields={[
            { name: "name", label: "Name of the system", required: true, placeholder: "ServiceNow" },
            { name: "requests_per_minute", label: "Requests a minute", type: "number", min: 1, max: 1000, value: 60 },
            { name: "expires_on", label: "Last day it works (optional)", type: "date" },
            {
              name: "roles",
              label: "Roles, which decide the records it sees",
              type: "checks",
              options: ROLES.filter((r) => r !== "admin").map((r) => ({ value: r, label: words(r) })),
            },
            {
              name: "scopes",
              label: "Scopes, which decide the requests it may send",
              type: "checks",
              options: scopes.map((s) => ({ value: s, label: s })),
            },
          ]}
        />
      )}
      <Table
        rows={clients}
        id={(c) => c.id}
        empty="No other system is connected."
        columns={[
          {
            label: "Client",
            cell: (c) => (
              <>
                {c.name}
                <br />
                <span className="soft">Key {c.key_prefix}…</span>
              </>
            ),
          },
          {
            label: "Status",
            cell: (c) => <Status value={c.revoked_at ? "turned_off" : expired(c) ? "expired" : "active"} />,
          },
          { label: "Roles", cell: (c) => c.roles.map(words).join(", ") },
          { label: "Scopes", cell: (c) => c.scopes.join(", ") },
          { label: "Limit", right: true, cell: (c) => `${c.requests_per_minute} a minute` },
          { label: "Works until", cell: (c) => day(c.expires_at) || "No end" },
          { label: "Last used", cell: (c) => time(c.last_used_at) || "Never" },
          {
            label: "",
            cell: (c) =>
              admin &&
              !c.revoked_at && (
                <div className="row">
                  {!expired(c) && (
                    <ActionForm
                      path={`/api-clients/${c.id}/key`}
                      label="Replace key"
                      tone="plain"
                      show="key"
                      done="Copy this key now. It is shown only once:"
                      confirm={{
                        title: `Replace the key of ${c.name}?`,
                        text: "The old key stops at once.",
                        keep: "Keep key",
                      }}
                    />
                  )}
                  <ActionForm
                    path={`/api-clients/${c.id}`}
                    method="DELETE"
                    label="Turn off"
                    tone="danger"
                    confirm={{ title: `Turn off ${c.name}?`, text: "This cannot be undone.", keep: "Keep it on" }}
                  />
                </div>
              ),
          },
        ]}
      />
    </div>
  );
}
