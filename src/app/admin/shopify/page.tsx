import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { options } from "@/components/options";
import { Head, one, pageOf, Pages, Section, Status, Table, Tabs, time, words, type Search } from "@/components/ui";
import { connected, env } from "@/config/env";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { check } from "@/services/shopify";
export const metadata = { title: "Shopify" };
const JOBS: [string, string][] = [
  ["webhooks", "Handle received messages"],
  ["shopify", "Send waiting changes"],
  ["orders", "Import orders from the last 3 days"],
  ["inventory", "Compare stock"],
  ["payouts", "Import payouts"],
];
export default async function Shopify({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    s = await searchParams,
    on = connected.shopify(),
    tab = one(s, "queue"),
    can = actor.roles.some((r) => ["admin", "sales"].includes(r));
  const shop = on && can ? await check(actor).catch((e: Error) => ({ error: e.message })) : null;
  const d = await read(actor, async (tx) => ({
    products: await views.productSync(tx),
    warehouses: await base.list(tx, "warehouses", { active: true }, "name"),
    links: await base.list(tx, "integration_mappings", { provider: "shopify", entity: "location" }),
    queue: await views.outbox(tx, {
      page: pageOf(s),
      status: tab === "all" ? undefined : ["failed", "dead", "pending", "sending"],
    }),
    inbox: await views.inbox(tx),
    runs: await base.list(tx, "sync_runs", { provider: "shopify" }, "started_at", true, 15),
  }));
  const locations = shop && "locations" in shop ? shop.locations : [];
  return (
    <div className="stack wide">
      <Head title="Shopify" />
      {!on ? (
        <div className="box stack tight">
          <p className="strong">Shopify is not connected.</p>
          <p>
            Add SHOPIFY_SHOP, SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET to the environment. The README shows where to
            find them. Everything except publishing and orders works without it, and changes wait here until then.
          </p>
        </div>
      ) : shop && "error" in shop ? (
        <p className="error">Shopify did not answer: {shop.error}</p>
      ) : (
        shop && (
          <p className="good">
            Connected to {shop.name} ({env().SHOPIFY_SHOP}).
          </p>
        )
      )}
      {on && can && (
        <Section title="Setup">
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
                done="Finished. See recent runs below."
              />
            ))}
          </div>
        </Section>
      )}
      <Section title="Products">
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
      </Section>
      <Section title="Changes to send">
        <div className="row between">
          <Tabs
            path="/admin/shopify"
            name="queue"
            value={tab}
            options={[
              ["", "Waiting and failed"],
              ["all", "All"],
            ]}
          />
          {can && (
            <ActionForm
              path="/integrations/retry"
              label="Try all failed again"
              tone="plain"
              body={{ queue: "outbox" }}
              done="Queued again."
            />
          )}
        </div>
        <Table
          rows={d.queue.rows}
          id={(q) => q.id}
          empty="Nothing is waiting."
          columns={[
            {
              label: "Change",
              cell: (q) => (
                <>
                  {words(q.type)}
                  <br />
                  <span className="soft">
                    to {q.destination}, {time(q.created_at)}
                  </span>
                </>
              ),
            },
            { label: "Status", cell: (q) => <Status value={q.status} /> },
            { label: "Tries", right: true, cell: (q) => q.attempts },
            {
              label: "Last answer",
              cell: (q) =>
                q.status === "delivered"
                  ? q.external_reference
                  : (q.error_history.at(-1)?.message ??
                    (q.destination === "email" && !connected.email() ? "Email is not connected" : "")),
            },
            {
              label: "",
              cell: (q) =>
                can &&
                ["failed", "dead"].includes(q.status) && (
                  <ActionForm path="/integrations/retry" label="Try again" body={{ queue: "outbox", id: q.id }} />
                ),
            },
          ]}
        />
        <Pages path="/admin/shopify" search={s} more={d.queue.more} />
      </Section>
      <div className="cols">
        <Section title="Messages from Shopify">
          <Table
            rows={d.inbox}
            id={(m) => m.id}
            empty="No messages yet."
            columns={[
              {
                label: "Message",
                cell: (m) => (
                  <>
                    {m.topic}
                    <br />
                    <span className="soft">{time(m.created_at)}</span>
                  </>
                ),
              },
              {
                label: "Status",
                cell: (m) => (
                  <>
                    <Status value={m.status} />
                    <br />
                    <span className="error">{m.last_error}</span>
                  </>
                ),
              },
              {
                label: "",
                cell: (m) =>
                  can &&
                  ["failed", "dead"].includes(m.status) && (
                    <ActionForm
                      path="/integrations/retry"
                      label="Try again"
                      body={{ queue: "webhook_inbox", id: m.id }}
                    />
                  ),
              },
            ]}
          />
        </Section>
        <Section title="Recent runs">
          <Table
            rows={d.runs}
            id={(r) => r.id}
            empty="No runs yet."
            columns={[
              {
                label: "Job",
                cell: (r) => (
                  <>
                    {words(r.job)}
                    <br />
                    <span className="soft">{time(r.started_at)}</span>
                  </>
                ),
              },
              {
                label: "Result",
                cell: (r) => (
                  <>
                    <Status value={r.ok === null ? "processing" : r.ok ? "completed" : "failed"} />
                    <br />
                    <span className="soft small">
                      {r.summary.error ??
                        Object.entries(r.summary)
                          .map(([k, v]) => `${k} ${Array.isArray(v) ? v.length : v}`)
                          .join(", ")}
                    </span>
                  </>
                ),
              },
            ]}
          />
        </Section>
      </div>
    </div>
  );
}
