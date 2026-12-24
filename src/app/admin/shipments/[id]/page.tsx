import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm, { type Field } from "@/components/ActionForm";
import { currencies, options, today } from "@/components/options";
import { shipmentHeader } from "@/components/shipmentFields";
import {
  day,
  Documents,
  Facts,
  Head,
  kinds,
  money,
  Section,
  Status,
  Steps,
  Table,
  time,
  Trail,
  usd,
  words,
} from "@/components/ui";
import Upload from "@/components/Upload";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
const PATH = ["preparing", "dispatched", "in_transit", "customs_clearance", "released", "delivered", "inspected"];
const NEXT: Record<string, [string, string][]> = {
  preparing: [["dispatched", "Mark dispatched"]],
  dispatched: [["in_transit", "Mark in transit"]],
  in_transit: [
    ["customs_clearance", "In customs"],
    ["delivered", "Mark delivered"],
  ],
  customs_clearance: [["released", "Released by customs"]],
  released: [["delivered", "Mark delivered"]],
};
export default async function Shipment({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params,
    note: Field[] = [{ name: "note", label: "Note (optional)", type: "textarea" }];
  const d = await read(actor, async (tx) => {
    const h = await base.find(tx, "shipments", { id });
    if (!h) return null;
    const run = (await base.list(tx, "landed_cost_runs", { shipment_id: id }, "created_at", true)).find(
      (r) => r.status !== "superseded",
    );
    return {
      h,
      run,
      runLines: run ? await views.landedLines(tx, run.id) : [],
      supplier: await base.find(tx, "suppliers", { id: h.supplier_id }),
      compliance: await base.find(tx, "shipment_compliance", { shipment_id: id }),
      lines: await views.shipmentLines(tx, id),
      receipts: await views.receiptLines(tx, { shipment: id }),
      costs: await base.list(tx, "shipment_costs", { shipment_id: id, voided: false }, "created_at"),
      bins: await views.binOptions(tx, h.warehouse_id),
      docs: await base.list(tx, "documents", { owner_type: "shipment", owner_id: id, uploaded: true }, "created_at"),
      history: await base.list(tx, "status_history", { entity_type: "shipment", entity_id: id }, "id", true),
    };
  });
  if (!d) notFound();
  const { h, run } = d,
    waiting = d.lines.filter((l) => l.received + l.missing < l.quantity),
    bins = options(
      d.bins,
      (b) => b.id,
      (b) => b.label,
    ),
    done = ["inspected", "cancelled"].includes(h.status);
  type Lot = views.LandedLine;
  return (
    <div className="stack wide">
      <Head title={h.number} back={["/admin/shipments", "Inbound shipments"]} status={h.status} />
      <Steps all={PATH} at={h.status} />
      {h.exception_note && <p className="error">Problem: {h.exception_note}</p>}
      <div className="row">
        {(NEXT[h.status] ?? []).map(([status, label]) => (
          <ActionForm key={status} path={`/shipments/${id}/status`} label={label} body={{ status }} fields={note} />
        ))}
        {h.status === "preparing" && (
          <ActionForm
            path={`/shipments/${id}/status`}
            label="Cancel shipment"
            tone="danger"
            body={{ status: "cancelled" }}
            confirm={{ title: `Cancel shipment ${h.number}?`, text: "This cannot be undone.", keep: "Keep shipment" }}
            fields={note}
          />
        )}
        {!done && (
          <ActionForm
            path={`/shipments/${id}`}
            method="PUT"
            label="Edit details or report a problem"
            submit="Save"
            fields={[
              ...shipmentHeader(h),
              { name: "exception_note", label: "Problem, if any", type: "textarea", value: h.exception_note },
            ]}
          />
        )}
      </div>
      <Facts
        items={[
          ["Supplier", d.supplier?.name],
          ["From", `${h.origin} ${h.origin_country}`],
          ["Carrier", h.carrier],
          ["Tracking number", h.tracking_number],
          ["Airway bill", h.airway_bill],
          ["Cartons", h.cartons],
          ["Weight", h.weight_g ? `${(h.weight_g / 1000).toFixed(1)} kg` : ""],
          ["Customs classification", h.customs_classification],
          ["Dispatched", time(h.dispatched_at)],
          ["Expected", day(h.expected_at)],
          ["Delivered", time(h.delivered_at)],
        ]}
      />
      <Section title="Goods">
        <Table
          rows={d.lines}
          id={(l) => l.id}
          empty=""
          columns={[
            { label: "Product", cell: (l) => l.description },
            {
              label: "Order",
              cell: (l) => <Link href={`/admin/purchase-orders/${l.purchase_order_id}`}>{l.order_number}</Link>,
            },
            { label: "Shipped", right: true, cell: (l) => l.quantity },
            { label: "Received", right: true, cell: (l) => l.received },
            { label: "Missing", right: true, cell: (l) => l.missing },
          ]}
        />
        {h.status === "delivered" && waiting.length > 0 && (
          <div className="box">
            <ActionForm
              open
              once
              path={`/shipments/${id}/receipts`}
              label="Receive and inspect"
              submit="Post receipt"
              done="Posted. Accepted units are now in stock."
              fields={[
                {
                  name: "lines",
                  label: "Count each product. Only accepted units can be sold.",
                  type: "rows",
                  columns: [
                    { name: "accepted", label: "Accepted", type: "number", min: 0 },
                    { name: "damaged", label: "Damaged", type: "number", min: 0 },
                    { name: "rejected", label: "Rejected", type: "number", min: 0 },
                    { name: "missing", label: "Missing", type: "number", min: 0 },
                    {
                      name: "bin_id",
                      label: "Bin",
                      type: "select",
                      options: bins,
                      value: bins[0]?.value,
                      required: true,
                    },
                    { name: "batch_number", label: "Batch" },
                  ],
                  rows: waiting.map((l) => ({
                    label: `${l.description}, ${l.quantity - l.received - l.missing} expected`,
                    fixed: { shipment_line_id: l.id },
                    values: { accepted: l.quantity - l.received - l.missing, damaged: 0, rejected: 0, missing: 0 },
                  })),
                },
                { name: "note", label: "Note (optional)", type: "textarea" },
              ]}
            />
          </div>
        )}
        {d.receipts.length > 0 && (
          <Table
            rows={d.receipts}
            id={(r) => r.id}
            empty=""
            columns={[
              {
                label: "Receipt",
                cell: (r) => (
                  <>
                    {r.number}
                    <br />
                    <span className="soft">{time(r.created_at)}</span>
                  </>
                ),
              },
              { label: "Product", cell: (r) => r.description },
              { label: "Batch", cell: (r) => r.batch_number },
              { label: "Accepted", right: true, cell: (r) => r.accepted },
              { label: "Damaged", right: true, cell: (r) => r.damaged },
              { label: "Rejected", right: true, cell: (r) => r.rejected },
              { label: "Missing", right: true, cell: (r) => r.missing },
            ]}
          />
        )}
      </Section>
      <div className="cols">
        <div className="stack wide">
          <Section title="Costs of this shipment">
            <Table
              rows={d.costs}
              id={(c) => c.id}
              empty="No costs yet. Add freight, customs and other charges."
              columns={[
                {
                  label: "Cost",
                  cell: (c) => (
                    <>
                      {words(c.type)}
                      <br />
                      <span className="soft">{c.description}</span>
                    </>
                  ),
                },
                { label: "Shared by", cell: (c) => words(c.allocation) },
                { label: "Amount", right: true, cell: (c) => money(c.amount_minor, c.currency) },
                { label: "In dollars", right: true, cell: (c) => usd(c.base_minor) },
                {
                  label: "",
                  cell: (c) =>
                    run?.status !== "final" && (
                      <ActionForm
                        path={`/shipment-costs/${c.id}`}
                        method="DELETE"
                        label="Remove"
                        tone="danger"
                        confirm={{
                          title: "Remove this cost?",
                          text: "Books gets a reversing entry.",
                          action: "Remove cost",
                          keep: "Keep cost",
                        }}
                      />
                    ),
                },
              ]}
            />
            {run?.status !== "final" && h.status !== "cancelled" && (
              <ActionForm
                path={`/shipments/${id}/costs`}
                label="Add a cost"
                submit="Save cost"
                fields={[
                  {
                    name: "type",
                    label: "Type",
                    type: "select",
                    options: ["freight", "insurance", "customs", "brokerage", "packaging", "other"].map((v) => ({
                      value: v,
                      label: words(v),
                    })),
                    required: true,
                  },
                  {
                    name: "currency",
                    label: "Currency",
                    type: "select",
                    options: await currencies(actor),
                    value: "USD",
                    required: true,
                  },
                  { name: "amount_minor", label: "Amount", type: "money", required: true },
                  { name: "cost_date", label: "Date", type: "date", value: today(), required: true },
                  {
                    name: "allocation",
                    label: "Share between products by",
                    type: "select",
                    options: [
                      { value: "quantity", label: "Units" },
                      { value: "weight", label: "Weight" },
                      { value: "value", label: "Purchase value" },
                      { value: "manual", label: "Amounts I enter below" },
                    ],
                    value: "quantity",
                    required: true,
                  },
                  { name: "description", label: "Description" },
                  ...d.lines.map((l): Field => ({
                    name: `manual_shares.${l.po_line_id}`,
                    label: `${l.description}, USD`,
                    type: "money",
                    help: "Only for amounts you enter yourself.",
                  })),
                ]}
              />
            )}
          </Section>
          <Section title="Landed cost">
            {run ? (
              <>
                <p>
                  <Status value={run.status} /> {usd(run.purchase_minor)} goods + {usd(run.expenses_minor)} expenses ={" "}
                  <span className="strong">{usd(run.total_minor)}</span>
                </p>
                <Table
                  rows={d.runLines}
                  id={(l) => l.id}
                  empty=""
                  columns={[
                    {
                      label: "Product",
                      cell: (l) => (
                        <>
                          {l.name}
                          <br />
                          <span className="soft">{l.sku}</span>
                        </>
                      ),
                    },
                    { label: "Units", right: true, cell: (l) => l.quantity },
                    { label: "Goods", right: true, cell: (l) => usd(l.purchase_minor) },
                    ...[...new Set(d.runLines.flatMap((l) => Object.keys(l.allocated)))].map((k) => ({
                      label: words(k),
                      right: true,
                      cell: (l: Lot) => usd(l.allocated[k]),
                    })),
                    {
                      label: "Per unit",
                      right: true,
                      cell: (l) => <span className="strong">${(Number(l.unit_cost_minor) / 100).toFixed(4)}</span>,
                    },
                  ]}
                />
              </>
            ) : (
              <p className="soft">Work this out after goods are received.</p>
            )}
            {run?.status !== "final" && d.receipts.length > 0 && (
              <div className="row">
                <ActionForm
                  path={`/shipments/${id}/landed-cost`}
                  label="Estimate landed cost"
                  tone="plain"
                  body={{ finalize: false }}
                  fields={[
                    {
                      name: "absorb_losses",
                      label: "Spread the cost of damaged, rejected and missing units over the good ones",
                      type: "checkbox",
                      full: true,
                    },
                  ]}
                />
                {h.status === "inspected" && (
                  <ActionForm
                    path={`/shipments/${id}/landed-cost`}
                    label="Finalize landed cost"
                    confirm={{
                      title: "Finalize landed cost?",
                      text: "Costs of this shipment cannot be changed afterwards.",
                      action: "Finalize",
                    }}
                    body={{ finalize: true }}
                    fields={[
                      {
                        name: "absorb_losses",
                        label: "Spread the cost of damaged, rejected and missing units over the good ones",
                        type: "checkbox",
                        full: true,
                      },
                    ]}
                  />
                )}
              </div>
            )}
          </Section>
        </div>
        <div className="stack wide">
          <Section title="Import compliance">
            <p>
              <Status value={d.compliance?.status ?? "pending"} />
            </p>
            {d.compliance?.notes && <p className="pre">{d.compliance.notes}</p>}
            {!done && (
              <ActionForm
                path={`/shipments/${id}/compliance`}
                label="Record review"
                fields={[
                  {
                    name: "status",
                    label: "Result",
                    type: "select",
                    options: [
                      { value: "cleared", label: "Cleared to import" },
                      { value: "blocked", label: "Blocked" },
                    ],
                    required: true,
                  },
                  { name: "notes", label: "What was checked", type: "textarea" },
                ]}
              />
            )}
          </Section>
          <Section title="Documents">
            <Documents rows={d.docs} mine={actor.userId} />
            <Upload
              ownerType="shipment"
              ownerId={id}
              kinds={kinds("commercial_invoice", "packing_list", "airway_bill", "customs", "other")}
            />
          </Section>
          <Section title="History">
            <Trail rows={d.history} />
          </Section>
        </div>
      </div>
    </div>
  );
}
