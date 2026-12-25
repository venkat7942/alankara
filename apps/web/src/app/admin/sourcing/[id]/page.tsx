import ActionForm from "@/components/ActionForm";
import GuidePanel from "@/components/GuidePanel";
import { day, Facts, Head, money, Section, Status, Table, usd } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export default async function Request({ params }: { params: Promise<{ id: string }> }) {
  await staffPage();
  const { id } = await params;
  const d = await api.get("/sourcing-requests/:id", { id });
  const r = d,
    { quotes } = d;
  return (
    <div className="stack wide">
      <Head title={r.title} back={["/admin/sourcing", "Quotes"]} status={r.status} entity="sourcing_request">
        {r.status === "open" && (
          <ActionForm
            path={`/sourcing-requests/${id}/close`}
            label="Close request"
            tone="danger"
            confirm={{ title: "Close this request without choosing a quote?", keep: "Keep open" }}
          />
        )}
      </Head>
      <GuidePanel guide={d.guide} />
      <Facts
        items={[
          ["Request", r.number],
          ["Quantity", r.quantity],
          ["Needed by", day(r.needed_by)],
        ]}
      />
      <p className="pre">{r.description}</p>
      <Section title="Quotes, cheapest first" id="quotes">
        <Table
          rows={quotes}
          id={(q) => q.id}
          empty="No quotes yet."
          columns={[
            {
              label: "Supplier",
              cell: (q) => (
                <>
                  {q.supplier_name}
                  <br />
                  <span className="soft pre">{q.notes}</span>
                </>
              ),
            },
            { label: "Per unit", right: true, cell: (q) => money(q.unit_cost_minor, q.currency) },
            { label: "About", right: true, cell: (q) => usd(q.usd) },
            { label: "Whole request", right: true, cell: (q) => usd(q.usd && q.usd * r.quantity) },
            { label: "Minimum", right: true, cell: (q) => q.moq },
            { label: "Lead time", right: true, cell: (q) => `${q.lead_time_days} days` },
            { label: "Valid until", cell: (q) => day(q.valid_until) },
            {
              label: "",
              cell: (q) =>
                q.status === "submitted" && r.status === "open" ? (
                  <ActionForm
                    path={`/quotations/${q.id}/select`}
                    label="Choose"
                    confirm={{
                      title: `Choose ${q.supplier_name}?`,
                      text: "The other quotes are declined.",
                      action: "Choose quote",
                    }}
                  />
                ) : (
                  <Status value={q.status} />
                ),
            },
          ]}
        />
      </Section>
    </div>
  );
}
