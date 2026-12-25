import ActionForm from "@/components/ActionForm";
import ShopifyState from "@/components/ShopifyState";
import { Head, one, pageOf, Pages, Section, Status, Table, Tabs, time, words, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Shopify messages" };
export default async function Messages({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await staffPage(),
    can = actor.roles.some((r) => ["admin", "sales"].includes(r));
  const s = await searchParams,
    tab = one(s, "queue"),
    [d, { connected }] = await Promise.all([
      api.get("/integrations/shopify", {
        query: { page: pageOf(s), status: tab === "all" ? "" : "failed,dead,pending,sending" },
      }),
      api.get("/settings"),
    ]);
  return (
    <div className="stack wide">
      <Head title="Messages" />
      <ShopifyState {...d} />
      <Section title="Changes to send">
        <div className="row between">
          <Tabs
            path="/admin/shopify/messages"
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
                    (q.destination === "email" && !connected.email ? "Email is not connected" : "")),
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
        <Pages path="/admin/shopify/messages" search={s} more={d.queue.more} />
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
