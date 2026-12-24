import { notFound } from "next/navigation";
import { day, Documents, Facts, Head, kinds, money, Section, Status, Table, words } from "@/components/ui";
import Upload from "@/components/Upload";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
const SAY: Record<string, string> = {
  submitted: "We check this invoice after the goods arrive and are counted.",
  on_hold: "Something on this invoice does not match the order or the goods we accepted. See the differences below.",
  matched: "This invoice matches. It is waiting for payment approval.",
  approved: "Approved. We will pay by the due date.",
};
export default async function Bill({ params }: { params: Promise<{ id: string }> }) {
  const actor = await supplierPage(),
    { id } = await params,
    d = await read(actor, async (tx) => {
      const b = await base.find(tx, "supplier_bills", { id });
      return (
        b && {
          b,
          lines: await views.billLines(tx, id),
          issues: (await base.list(tx, "match_exceptions", { bill_id: id }, "created_at")).filter(
            (e) => e.status !== "superseded",
          ),
          credits: await base.list(tx, "supplier_credits", { bill_id: id, status: "approved" }),
          docs: await base.list(tx, "documents", { owner_type: "supplier_bill", owner_id: id, uploaded: true }),
        }
      );
    });
  if (!d) notFound();
  const { b } = d,
    m = (n: number) => money(n, b.currency);
  return (
    <div className="stack wide">
      <Head
        title={`Invoice ${b.supplier_invoice_number}`}
        back={["/supplier/bills", "Your invoices"]}
        status={b.status}
      />
      {SAY[b.status] && <p>{SAY[b.status]}</p>}
      <Facts
        items={[
          ["Date", day(b.invoice_date)],
          ["Due", day(b.due_date)],
          ["Total", m(b.total_minor)],
          ["Credits", b.credited_minor ? m(b.credited_minor) : ""],
          ["Paid", m(b.paid_minor)],
          ["Still owed", m(b.total_minor - b.credited_minor - b.paid_minor)],
        ]}
      />
      <Table
        rows={d.lines}
        id={(l) => l.id}
        empty=""
        columns={[
          { label: "Product", cell: (l) => l.description },
          { label: "Billed", right: true, cell: (l) => l.quantity },
          { label: "Accepted", right: true, cell: (l) => l.accepted },
          { label: "Unit price", right: true, cell: (l) => m(l.unit_cost_minor) },
          { label: "Amount", right: true, cell: (l) => m(l.quantity * l.unit_cost_minor) },
        ]}
      />
      {d.issues.length > 0 && (
        <Section title="Differences">
          <Table
            rows={d.issues}
            id={(e) => e.id}
            empty=""
            columns={[
              { label: "Difference", cell: (e) => words(e.type) },
              { label: "Amount", right: true, cell: (e) => m(e.difference_minor) },
              {
                label: "Result",
                cell: (e) => (
                  <>
                    <Status value={e.status} />
                    <br />
                    <span className="soft">{e.resolution_note}</span>
                  </>
                ),
              },
            ]}
          />
        </Section>
      )}
      {d.credits.length > 0 && (
        <Section title="Credit notes">
          <Table
            rows={d.credits}
            id={(c) => c.id}
            empty=""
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
            ]}
          />
        </Section>
      )}
      <Section title="Invoice file">
        <Documents rows={d.docs} mine={actor.userId} />
        <Upload ownerType="supplier_bill" ownerId={id} kinds={kinds("invoice")} />
      </Section>
    </div>
  );
}
