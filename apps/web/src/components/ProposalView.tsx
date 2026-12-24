import ActionForm from "@/components/ActionForm";
import { Facts, money, time } from "@/components/ui";
import type { Row } from "@alankara/shared/dto/answers";
type Proposal = Omit<Row<"proposals">, "supplier_id">;
export function ProposalFacts({ p }: { p: Proposal }) {
  return (
    <>
      <p className="pre">{p.description}</p>
      <Facts
        items={[
          ["Cost per unit", money(p.unit_cost_minor, p.currency)],
          ["Minimum order", p.moq],
          ["Available now", p.available_quantity],
          ["Lead time", `${p.lead_time_days} days`],
          ["Category", p.category],
          ["Made by", p.manufacturer],
          ["Sourced from", p.source_location],
          ["Country of origin", p.origin_country],
          ["Customs code", p.hs_code],
          ["Weight", p.weight_g ? `${p.weight_g} g` : ""],
          ["Size", p.length_mm ? `${p.length_mm} x ${p.width_mm} x ${p.height_mm} mm` : ""],
          ["Packaging", p.packaging],
          ["Payment terms", p.payment_terms],
          ["Supplier code", p.supplier_sku],
          ["Variants", (p.variants as { title: string }[]).map((v) => v.title).join(", ")],
        ]}
      />
    </>
  );
}
export function Negotiation({
  p,
  rows,
  side,
}: {
  p: Proposal;
  rows: Omit<Row<"proposal_messages">, "created_by">[];
  side: "supplier" | "business";
}) {
  const open = ["submitted", "negotiating"].includes(p.status);
  return (
    <section className="stack">
      <h2>Negotiation</h2>
      {rows.length ? (
        <div className="talk">
          {rows.map((m) => (
            <div key={m.id} className={m.side === side ? "mine" : ""}>
              <p className="pre">{m.body}</p>
              {m.offered_unit_cost_minor && (
                <p className="strong">Offer: {money(m.offered_unit_cost_minor, p.currency)} per unit</p>
              )}
              {m.offered_moq && <p className="strong">Minimum order: {m.offered_moq}</p>}
              <p className="soft small">
                {m.side === side ? "You" : side === "supplier" ? "Alankara" : "Supplier"}, {time(m.created_at)}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="soft">No messages yet.</p>
      )}
      {open && (
        <ActionForm
          path={`/proposals/${p.id}/messages`}
          label="Write a message"
          submit="Send"
          done="Sent."
          fields={[
            { name: "body", label: "Message", type: "textarea", required: true },
            {
              name: "offered_unit_cost_minor",
              label: `Offer per unit in ${p.currency} (optional)`,
              type: "money",
              help: side === "supplier" ? "This changes the price on your proposal." : undefined,
            },
            { name: "offered_moq", label: "Minimum order (optional)", type: "number", min: 1 },
          ]}
        />
      )}
    </section>
  );
}
