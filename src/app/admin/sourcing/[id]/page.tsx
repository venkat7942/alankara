import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { day, Facts, Head, money, Section, Status, Table, usd } from "@/components/ui";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export default async function Request({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params;
  const d = await read(actor, async (tx) => {
    const r = await base.find(tx, "sourcing_requests", { id });
    return r && { r, quotes: await views.quotes(tx, id) };
  });
  if (!d) notFound();
  const { r, quotes } = d,
    chosen = quotes.find((q) => q.status === "selected");
  return (
    <div className="stack wide">
      <Head title={r.title} back={["/admin/sourcing", "Sourcing"]} status={r.status}>
        {r.status === "open" && (
          <ActionForm
            path={`/sourcing-requests/${id}/close`}
            label="Close request"
            tone="danger"
            confirm={{ title: "Close this request without choosing a quote?", keep: "Keep open" }}
          />
        )}
      </Head>
      <Facts
        items={[
          ["Request", r.number],
          ["Quantity", r.quantity],
          ["Needed by", day(r.needed_by)],
        ]}
      />
      <p className="pre">{r.description}</p>
      <Section title="Quotes, cheapest first">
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
      {chosen && (
        <div>
          {r.variant_id ? (
            <Link
              className="btn"
              href={`/admin/purchase-orders/new?supplier=${chosen.supplier_id}&variant=${r.variant_id}&quantity=${r.quantity}&cost=${chosen.unit_cost_minor}&currency=${chosen.currency}`}
            >
              Make purchase order
            </Link>
          ) : (
            <p>
              This was for a new product. Ask {chosen.supplier_name} to send it as a product proposal, approve it, then
              order.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
