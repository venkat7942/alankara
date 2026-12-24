import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { today } from "@/components/options";
import { day, Documents, Facts, Head, kinds, money, Section, Status, Table, Trail, usd, words } from "@/components/ui";
import Upload from "@/components/Upload";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
export default async function Bill({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params;
  const d = await read(actor, async (tx) => {
    const b = await base.find(tx, "supplier_bills", { id });
    return (
      b && {
        b,
        supplier: await base.find(tx, "suppliers", { id: b.supplier_id }),
        po: await base.find(tx, "purchase_orders", { id: b.purchase_order_id }),
        lines: await views.billLines(tx, id),
        issues: (await base.list(tx, "match_exceptions", { bill_id: id }, "created_at")).filter(
          (e) => e.status !== "superseded",
        ),
        credits: await base.list(tx, "supplier_credits", { bill_id: id }, "created_at"),
        payments: (await views.payments(tx, { bill: id })).rows,
        docs: await base.list(tx, "documents", { owner_type: "supplier_bill", owner_id: id, uploaded: true }),
        history: await base.list(tx, "status_history", { entity_type: "supplier_bill", entity_id: id }, "id", true),
      }
    );
  });
  if (!d) notFound();
  const { b } = d,
    m = (n: number) => money(n, b.currency),
    owed = b.total_minor - b.credited_minor - b.paid_minor,
    name = (lineId: string | null) => d.lines.find((l) => l.po_line_id === lineId)?.description ?? "Other charges",
    amount = (t: string, type: string) => (type === "quantity" ? t : m(Number(t)));
  return (
    <div className="stack wide">
      <Head title={b.number} back={["/admin/bills", "Supplier bills"]} status={b.status} />
      {b.status === "submitted" && (
        <p>This bill is waiting for the goods to be counted. It is matched by itself when they arrive.</p>
      )}
      <div className="row">
        {["submitted", "on_hold"].includes(b.status) && (
          <ActionForm
            path={`/supplier-bills/${id}/match`}
            label="Match now"
            tone="plain"
            done="Matched against the order and the accepted goods."
          />
        )}
        {b.status === "matched" && (
          <ActionForm
            path={`/supplier-bills/${id}/approve`}
            label="Approve for payment"
            done="Approved. Any advance was used first."
          />
        )}
        {["submitted", "on_hold", "matched"].includes(b.status) && (
          <ActionForm
            path={`/supplier-bills/${id}/reject`}
            label="Reject bill"
            tone="danger"
            fields={[{ name: "note", label: "Reason, shown to the supplier", type: "textarea", required: true }]}
            confirm={{
              title: `Reject bill ${b.number}?`,
              text: "This cannot be undone. The supplier must send a new bill.",
              keep: "Keep bill",
            }}
          />
        )}
      </div>
      <Facts
        items={[
          [
            "Supplier",
            <Link key="s" href={`/admin/suppliers/${b.supplier_id}`}>
              {d.supplier?.name}
            </Link>,
          ],
          ["Supplier's invoice", b.supplier_invoice_number],
          [
            "Purchase order",
            <Link key="p" href={`/admin/purchase-orders/${b.purchase_order_id}`}>
              {d.po?.number}
            </Link>,
          ],
          ["Invoice date", day(b.invoice_date)],
          ["Due", day(b.due_date)],
          [
            "Total",
            <>
              {m(b.total_minor)}
              <br />
              <span className="soft">{usd(b.total_minor * Number(b.fx_rate))}</span>
            </>,
          ],
          ["Credits", m(b.credited_minor)],
          ["Paid", m(b.paid_minor)],
          [
            "Still owed",
            <span key="o" className="strong">
              {m(owed)}
            </span>,
          ],
        ]}
      />
      <Section title="Order, goods and bill side by side">
        <Table
          rows={d.lines}
          id={(l) => l.id}
          empty=""
          columns={[
            { label: "Product", cell: (l) => l.description },
            { label: "Ordered", right: true, cell: (l) => l.ordered },
            { label: "Accepted", right: true, cell: (l) => l.accepted },
            {
              label: "Billed",
              right: true,
              cell: (l) => <span className={l.quantity > l.accepted ? "error" : ""}>{l.quantity}</span>,
            },
            { label: "Order price", right: true, cell: (l) => m(l.po_unit) },
            {
              label: "Billed price",
              right: true,
              cell: (l) => <span className={l.unit_cost_minor > l.po_unit ? "error" : ""}>{m(l.unit_cost_minor)}</span>,
            },
            { label: "Amount", right: true, cell: (l) => m(l.quantity * l.unit_cost_minor) },
          ]}
        />
      </Section>
      {d.issues.length > 0 && (
        <Section title="Differences">
          <Table
            rows={d.issues}
            id={(e) => e.id}
            empty=""
            columns={[
              {
                label: "Difference",
                cell: (e) => (
                  <>
                    {words(e.type)}
                    <br />
                    <span className="soft">{name(e.po_line_id)}</span>
                  </>
                ),
              },
              { label: "Expected", cell: (e) => amount(e.expected, e.type) },
              { label: "On the bill", cell: (e) => amount(e.actual, e.type) },
              { label: "Amount", right: true, cell: (e) => m(e.difference_minor) },
              {
                label: "Result",
                cell: (e) =>
                  e.status === "resolved" ? (
                    <>
                      {e.resolution === "credit" ? "Credit approved" : "Accepted"}
                      <br />
                      <span className="soft">{e.resolution_note}</span>
                    </>
                  ) : e.credit_id ? (
                    "Credit waiting for approval"
                  ) : (
                    <div className="row">
                      <ActionForm
                        path={`/match-exceptions/${e.id}/resolution`}
                        label="Ask for credit"
                        submit="Create credit note"
                        body={{ resolution: "credit" }}
                        fields={[{ name: "note", label: "Reason", type: "textarea", required: true }]}
                      />
                      <ActionForm
                        path={`/match-exceptions/${e.id}/resolution`}
                        label="Accept as is"
                        body={{ resolution: "accepted" }}
                        fields={[
                          { name: "note", label: "Why it is fine to pay this", type: "textarea", required: true },
                        ]}
                      />
                    </div>
                  ),
              },
            ]}
          />
        </Section>
      )}
      <div className="cols">
        <div className="stack wide">
          <Section title="Credit notes">
            <Table
              rows={d.credits}
              id={(c) => c.id}
              empty="No credits."
              columns={[
                {
                  label: "Credit",
                  cell: (c) => (
                    <>
                      {c.number}
                      <br />
                      <span className="soft">{c.reason}</span>
                    </>
                  ),
                },
                { label: "Amount", right: true, cell: (c) => m(c.amount_minor) },
                {
                  label: "Status",
                  cell: (c) =>
                    c.status === "draft" ? (
                      <div className="row">
                        <ActionForm
                          path={`/supplier-credits/${c.id}/decision`}
                          label="Approve credit"
                          body={{ approve: true }}
                        />
                        <ActionForm
                          path={`/supplier-credits/${c.id}/decision`}
                          label="Void"
                          tone="danger"
                          body={{ approve: false }}
                          confirm={{
                            title: `Void credit ${c.number}?`,
                            text: "This cannot be undone.",
                            action: "Void credit",
                            keep: "Keep credit",
                          }}
                        />
                      </div>
                    ) : (
                      <Status value={c.status} />
                    ),
                },
              ]}
            />
            {!["rejected", "paid"].includes(b.status) && (
              <ActionForm
                path={`/supplier-bills/${id}/credits`}
                label="Add another credit"
                submit="Create credit note"
                body={{ return_id: null }}
                fields={[
                  { name: "amount_minor", label: `Amount in ${b.currency}`, type: "money", required: true },
                  { name: "reason", label: "Reason", type: "textarea", required: true },
                ]}
              />
            )}
          </Section>
          <Section title="Payments used on this bill">
            <Table
              rows={d.payments}
              id={(p) => p.id}
              empty="No payments recorded."
              columns={[
                { label: "Record", cell: (p) => `${p.number}, ${p.kind}` },
                { label: "Paid on", cell: (p) => day(p.paid_on) },
                { label: "Bank reference", cell: (p) => p.reference },
                { label: "Amount", right: true, cell: (p) => m(p.amount_minor) },
              ]}
            />
            {["approved", "partially_paid"].includes(b.status) && (
              <>
                <p>Pay the supplier at your bank first, then write it down here. Alankara never moves money.</p>
                <ActionForm
                  once
                  path="/supplier-payments"
                  label="Record a payment you made"
                  submit="Record payment"
                  done="Recorded. No money was moved by Alankara."
                  body={{ bill_id: id, purchase_order_id: null }}
                  fields={[
                    {
                      name: "amount_minor",
                      label: `Amount in ${b.currency}`,
                      type: "money",
                      required: true,
                      value: owed,
                    },
                    { name: "paid_on", label: "Paid on", type: "date", required: true, value: today() },
                    { name: "method", label: "How it was paid", required: true, placeholder: "Bank wire" },
                    { name: "reference", label: "Bank reference", required: true },
                    { name: "fx_rate", label: "Exchange rate used (optional)", placeholder: "0.0119" },
                  ]}
                />
              </>
            )}
          </Section>
        </div>
        <div className="stack wide">
          <Section title="Documents">
            <Documents rows={d.docs} mine={actor.userId} />
            <Upload ownerType="supplier_bill" ownerId={id} kinds={kinds("invoice", "other")} />
          </Section>
          <Section title="History">
            <Trail rows={d.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
