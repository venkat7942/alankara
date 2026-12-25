import Link from "next/link";
import type { Answer } from "@alankara/shared/dto/answers";
import ActionForm from "./ActionForm";
import RelatedList from "./RelatedList";
import { money, Status } from "./ui";

type Dispute = Answer<"/supplier-disputes">["rows"][number];
export const REASONS: Record<string, string> = {
  damaged: "Damaged",
  missing: "Missing",
  wrong_item: "Wrong item",
  quality: "Poor quality",
  price: "Wrong price",
};
const reasons = Object.entries(REASONS).map(([value, label]) => ({ value, label }));
/** Claims against a supplier, with the way each one can end. */
export default function Disputes({ rows, add }: { rows: Dispute[]; add?: React.ReactNode }) {
  return (
    <RelatedList
      id="disputes"
      title="Disputes"
      rows={rows}
      rowId={(d) => d.id}
      empty="No disputes. Open one when units arrive damaged, missing or wrong."
      columns={[
        {
          label: "Dispute",
          cell: (d) => (
            <>
              {d.number}
              <br />
              <span className="soft">
                {d.quantity} {REASONS[d.reason]?.toLowerCase()}, {d.description}
              </span>
              {d.note && (
                <>
                  <br />
                  <span className="soft">{d.note}</span>
                </>
              )}
            </>
          ),
        },
        { label: "Worth", right: true, cell: (d) => money(d.amount_minor, d.currency) },
        { label: "Status", cell: (d) => <Status value={d.status} /> },
        {
          label: "Result",
          cell: (d) =>
            d.status === "open" ? (
              <Settle d={d} />
            ) : d.replacement_order_id ? (
              <Link href={`/admin/purchase-orders/${d.replacement_order_id}`}>
                Free replacement {d.replacement_number}
              </Link>
            ) : d.credit_number ? (
              `Credit ${d.credit_number}`
            ) : d.outcome === "not_billed" ? (
              "They did not charge for it"
            ) : (
              <>
                {d.answer}
                {d.status === "refused" && (
                  <ActionForm
                    path={`/supplier-disputes/${d.id}/answer`}
                    label="Open it again"
                    tone="plain"
                    body={{ outcome: "reopened", note: "" }}
                  />
                )}
              </>
            ),
        },
      ]}
    >
      {add}
    </RelatedList>
  );
}
const Settle = ({ d }: { d: Dispute }) => (
  <ActionForm
    path={`/supplier-disputes/${d.id}/answer`}
    label="Settle"
    submit="Save the result"
    fields={[
      {
        name: "outcome",
        label: "How did it end?",
        type: "select",
        required: true,
        options: [
          { value: "credit", label: "They lower the bill (credit note)" },
          ...(["quality", "price"].includes(d.reason)
            ? []
            : [{ value: "replacement", label: "They send new ones for free" }]),
          { value: "not_billed", label: "They never charged for it" },
          { value: "refused", label: "They refused" },
        ],
      },
      {
        name: "amount_minor",
        label: `Credit in ${d.currency}`,
        type: "money",
        value: d.amount_minor,
        help: "Only used for a credit note.",
      },
      { name: "note", label: "What they answered", type: "textarea" },
    ]}
  />
);
/** Opens a dispute about one line of an order. */
export const OpenDispute = ({ lines }: { lines: { po_line_id: string; label: string; bad: number }[] }) =>
  lines.length > 0 && (
    <ActionForm
      path="/supplier-disputes"
      label="Open a dispute"
      submit="Open dispute"
      fields={[
        {
          name: "po_line_id",
          label: "Product",
          type: "select",
          required: true,
          value: lines.length === 1 ? lines[0]!.po_line_id : null,
          options: lines.map((l) => ({
            value: l.po_line_id,
            label: l.bad ? `${l.label}, ${l.bad} damaged, rejected or missing` : l.label,
          })),
        },
        { name: "reason", label: "What is wrong", type: "select", required: true, options: reasons },
        {
          name: "quantity",
          label: "Units",
          type: "number",
          min: 1,
          required: true,
          value: lines.length === 1 ? lines[0]!.bad || 1 : 1,
        },
        { name: "amount_minor", label: "Worth", type: "money", help: "Left empty, the units times their price." },
        { name: "note", label: "What happened", type: "textarea" },
      ]}
    />
  );
