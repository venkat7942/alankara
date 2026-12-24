import ActionForm from "@/components/ActionForm";
import { day, Facts, Head, money, Section, Status } from "@/components/ui";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export default async function Request({ params }: { params: Promise<{ id: string }> }) {
  await supplierPage();
  const { id } = await params,
    d = await api.get("/supplier/requests/:id", { id });
  const r = d,
    q = d.quote;
  return (
    <div className="stack wide">
      <Head title={r.title} back={["/supplier/requests", "Requests for quotes"]} status={r.status} />
      <p className="pre">{r.description}</p>
      <Facts
        items={[
          ["Request", r.number],
          ["Quantity", r.quantity],
          ["Needed by", day(r.needed_by)],
        ]}
      />
      <Section title="Your quote">
        {q ? (
          <>
            <p>
              <Status value={q.status} />
            </p>
            <Facts
              items={[
                ["Per unit", money(q.unit_cost_minor, q.currency)],
                ["Minimum order", q.moq],
                ["Lead time", `${q.lead_time_days} days`],
                ["Valid until", day(q.valid_until)],
                ["Notes", q.notes],
              ]}
            />
          </>
        ) : (
          <p className="soft">Not sent yet.</p>
        )}
        {r.status === "open" && (
          <ActionForm
            path={`/sourcing-requests/${id}/quotations`}
            label={q ? "Change quote" : "Send a quote"}
            submit="Send quote"
            done="Sent."
            fields={[
              {
                name: "currency",
                label: "Currency",
                type: "select",
                options: [
                  { value: "INR", label: "INR" },
                  { value: "USD", label: "USD" },
                ],
                value: q?.currency ?? "INR",
                required: true,
              },
              {
                name: "unit_cost_minor",
                label: "Price per unit",
                type: "money",
                value: q?.unit_cost_minor,
                required: true,
              },
              { name: "moq", label: "Minimum order", type: "number", min: 1, value: q?.moq ?? 1, required: true },
              {
                name: "lead_time_days",
                label: "Days to make or buy",
                type: "number",
                min: 0,
                value: q?.lead_time_days,
                required: true,
              },
              { name: "valid_until", label: "Valid until", type: "date", value: q?.valid_until },
              { name: "notes", label: "Notes", type: "textarea", value: q?.notes },
            ]}
          />
        )}
      </Section>
    </div>
  );
}
