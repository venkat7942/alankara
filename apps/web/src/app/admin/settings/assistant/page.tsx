import ActionForm from "@/components/ActionForm";
import { Facts, Head, Section, Table, time, words } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import Check from "./Check";

export const metadata = { title: "Assistant" };
const LEVEL: Record<string, string> = {
  read: "Answers straight away",
  draft: "Saves a draft",
  change: "Asks you to confirm",
  high: "Asks you to confirm twice",
};
export default async function AssistantSettings() {
  const actor = await staffPage(),
    admin = actor.roles.includes("admin"),
    d = await api.get("/assistant"),
    number = (n: number) => n.toLocaleString("en-US");
  return (
    <div className="stack wide">
      <Head title="Assistant" />
      <Section title="Connection">
        <p>
          {d.ready ? (
            <span className="good">The AI service is set up.</span>
          ) : (
            <>
              The AI service is not set up. Every page, all suggestions and the jobs done by question and answer work
              without it. To let the assistant understand any sentence and read bills, add{" "}
              {[!d.enabled && "AI_ENABLED=true", !d.has_key && "AI_API_KEY"].filter(Boolean).join(" and ")} to the
              environment of the API. Never type the key here or in a conversation.
            </>
          )}
        </p>
        <Facts
          items={[
            ["Turned on", d.enabled ? "Yes" : "No"],
            ["Provider", words(d.provider)],
            ["Model", d.model],
            ["Key", d.has_key ? "Filled in" : "Not set"],
          ]}
        />
        {admin && <Check />}
      </Section>
      {admin && (
        <section className="group">
          <ActionForm
            open
            path="/settings/rules"
            method="PUT"
            label="Limits"
            submit="Save limits"
            intro="A token is about three quarters of an English word. One question can use several thousand. When the monthly limit is reached, the suggestions and the jobs done by question and answer still work."
            fields={[
              {
                name: "settings.assistantMonthlyTokens",
                label: "Most tokens in a month",
                type: "number",
                min: 1000,
                value: d.monthly_tokens,
                help: "Empty means no limit.",
              },
              {
                name: "settings.assistantDays",
                label: "Delete conversations after, days",
                type: "number",
                min: 1,
                value: d.keep_days,
                required: true,
                help: "Counted from the last message.",
              },
            ]}
          />
        </section>
      )}
      {(admin || actor.roles.includes("auditor")) && (
        <>
          <Section title="Used this month">
            <Facts
              items={[
                ["Questions", number(d.usage.requests)],
                ["Without an answer", number(d.usage.failed)],
                ["Actions", number(d.usage.actions)],
                ["Tokens", number(d.usage.tokens)],
              ]}
            />
          </Section>
          <Section title="Latest questions">
            <p className="soft">What was said is not shown here.</p>
            <Table
              rows={d.recent}
              id={(r) => r.id}
              empty="Nothing was asked yet."
              columns={[
                { label: "When", cell: (r) => time(r.at) },
                { label: "Where", cell: (r) => (r.place === "website" ? "Website" : "Admin") },
                {
                  label: "Result",
                  cell: (r) => words(r.outcome) + (r.error_category && `, ${words(r.error_category).toLowerCase()}`),
                },
                { label: "Actions", right: true, cell: (r) => r.actions },
                { label: "Tokens", right: true, cell: (r) => number(r.input_tokens + r.output_tokens) },
                { label: "Seconds", right: true, cell: (r) => (r.ms / 1000).toFixed(1) },
              ]}
            />
          </Section>
          <Section title="Latest changes">
            <Table
              rows={d.done}
              id={(r) => r.id}
              empty="No card was made yet."
              columns={[
                { label: "When", cell: (r) => time(r.created_at) },
                { label: "Action", cell: (r) => words(r.action) },
                { label: "Record", cell: (r) => words(r.entity_type) },
                { label: "Result", cell: (r) => (r.status === "proposed" ? "Not confirmed" : words(r.status)) },
              ]}
            />
          </Section>
        </>
      )}
      <Section title="What it can do for you">
        {d.capabilities.map((c) => (
          <details key={c.module}>
            <summary className="link">
              {c.module}, {c.actions.length}
            </summary>
            <ul className="log">
              {c.actions.map((a) => (
                <li key={a.title} className="row between">
                  {a.title}
                  <span className="soft">{LEVEL[a.level]}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </Section>
    </div>
  );
}
