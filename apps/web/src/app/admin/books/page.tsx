import ActionForm from "@/components/ActionForm";
import {
  day,
  Find,
  Head,
  money,
  one,
  pageOf,
  Pages,
  Section,
  Status,
  Table,
  Tabs,
  time,
  usd,
  words,
  type Search,
} from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Books sync" };
const SETS: Record<string, string[] | undefined> = {
  "": undefined,
  waiting: ["pending", "sending", "failed", "dead"],
  problem: ["failed", "dead"],
  delivered: ["delivered"],
};
export default async function Books({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    status = one(s, "status"),
    q = one(s, "q"),
    d = await api.get("/integrations/books", { query: { status: SETS[status], search: q, page: pageOf(s) } }),
    on = d.connected;
  return (
    <div className="stack wide">
      <Head title="Books sync" />
      <p className={on ? "good" : ""}>
        {on
          ? "Druthion Books is connected."
          : "Druthion Books is not connected. Every event below is kept and will be sent, oldest first, once BOOKS_EVENTS_URL and BOOKS_SIGNING_SECRET are set."}
      </p>
      <div className="stats">
        {[
          ["pending", "waiting"],
          ["failed", "will be tried again"],
          ["dead", "need you"],
          ["delivered", "confirmed by Books"],
        ].map(([k, l]) => (
          <div key={k} className={k === "dead" && d.counts[k!] ? "alert" : ""}>
            <b>{d.counts[k!] ?? 0}</b>
            {l}
          </div>
        ))}
      </div>
      {on && (
        <div className="row">
          <ActionForm path="/integrations/jobs" label="Send now" body={{ job: "books" }} done="Finished sending." />
          <ActionForm
            path="/integrations/jobs"
            label="Ask Books about unconfirmed events"
            tone="plain"
            body={{ job: "books_reconcile" }}
            done="Checked with Books."
          />
          <ActionForm
            path="/integrations/retry"
            label="Try all failed again"
            tone="plain"
            body={{ queue: "financial_events" }}
            done="Queued again."
          />
        </div>
      )}
      <Section title="Financial events">
        <Tabs
          path="/admin/books"
          name="status"
          value={status}
          options={[
            ["", "All"],
            ["waiting", "Not confirmed"],
            ["problem", "Problems"],
            ["delivered", "Confirmed"],
          ]}
        />
        <Find value={q} label="Type or document number" keep={{ status }} />
        <Table
          rows={d.events.rows}
          id={(e) => e.id}
          empty="No events here."
          columns={[
            {
              label: "Event",
              cell: (e) => (
                <>
                  {words(e.type)}
                  <br />
                  <span className="soft small">
                    {Object.entries(e.refs)
                      .filter(([, v]) => typeof v === "string" && !/^[0-9a-f-]{36}$/.test(v))
                      .slice(0, 4)
                      .map(([k, v]) => `${words(k)} ${v}`)
                      .join(", ")}
                  </span>
                </>
              ),
            },
            { label: "Date", cell: (e) => day(e.transaction_date) },
            { label: "Amount", right: true, cell: (e) => money(e.amount_minor, e.currency) },
            { label: "In dollars", right: true, cell: (e) => usd(e.usd_minor) },
            {
              label: "Status",
              cell: (e) => (
                <>
                  <Status value={e.status} />
                  {e.status !== "delivered" && e.error_history.length > 0 && (
                    <>
                      <br />
                      <span className="error small">
                        {e.error_history.at(-1).message} ({e.retry_count} tries)
                      </span>
                    </>
                  )}
                </>
              ),
            },
            { label: "Books reference", cell: (e) => e.books_reference },
            {
              label: "",
              cell: (e) =>
                ["failed", "dead"].includes(e.status) && (
                  <ActionForm
                    path="/integrations/retry"
                    label="Try again"
                    body={{ queue: "financial_events", id: e.id }}
                  />
                ),
            },
          ]}
        />
        <Pages path="/admin/books" search={s} more={d.events.more} />
      </Section>
      <Section title="Shopify payouts">
        <Table
          rows={d.payouts}
          id={(p) => p.id}
          empty="No payouts imported. Use Import payouts on the Shopify page."
          columns={[
            { label: "Date", cell: (p) => day(p.issued_on) },
            { label: "Status", cell: (p) => <Status value={p.status} /> },
            { label: "Gross", right: true, cell: (p) => money(p.gross_minor, p.currency) },
            { label: "Fees", right: true, cell: (p) => money(p.fees_minor, p.currency) },
            { label: "Paid to bank", right: true, cell: (p) => money(p.net_minor, p.currency) },
            { label: "Imported", cell: (p) => time(p.created_at) },
          ]}
        />
      </Section>
    </div>
  );
}
