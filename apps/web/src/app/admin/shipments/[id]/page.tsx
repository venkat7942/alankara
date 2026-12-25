import Link from "next/link";
import ActionForm, { type Field } from "@/components/ActionForm";
import { choices, options } from "@/components/options";
import { today } from "@alankara/shared/utilities/dates";
import { detailFacts } from "@/components/details";
import Disputes, { OpenDispute } from "@/components/Disputes";
import GuidePanel from "@/components/GuidePanel";
import RecordBar from "@/components/RecordBar";
import RelatedList, { Jump } from "@/components/RelatedList";
import { shipmentHeader } from "@/components/shipmentFields";
import { INCOTERMS, type Incoterm } from "@alankara/shared/utilities/buying";
import type { Values } from "@alankara/shared/utilities/fields";
import {
  day,
  Documents,
  Facts,
  kinds,
  money,
  Status,
  Steps,
  Table,
  time,
  Trail,
  usd,
  words,
  type Search,
} from "@/components/ui";
import Upload from "@/components/Upload";
import { api } from "@/client/api";
import { relatedOf } from "@/client/columns";
import { beside } from "@/client/lists";
import { staffPage } from "@/client/session";
import { shipmentList } from "../list";

export const metadata = { title: "Shipment" };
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
export default async function Shipment({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const actor = await staffPage(),
    { id } = await params,
    note: Field[] = [{ name: "note", label: "Note (optional)", type: "textarea" }];
  const [d, config, near] = await Promise.all([
    api.get("/shipments/:id", { id }),
    api.get("/config/:entity", { entity: "shipment" }),
    beside("/admin/shipments", id, await searchParams, shipmentList),
  ]);
  const h = d,
    { run } = d,
    waiting = d.lines.filter((l) => l.received + l.missing < l.quantity),
    bins = options(
      d.bins,
      (b) => b.id,
      (b) => b.label,
    ),
    done = ["inspected", "cancelled"].includes(h.status);
  type Lot = (typeof d.run_lines)[number];
  const included = d.terms.filter((t) => INCOTERMS[t.incoterm as Incoterm].covers.length);
  const move = (status: string, tone: "main" | "plain" | "danger") => (
    <ActionForm
      key={status}
      path={`/shipments/${id}/status`}
      label={NEXT[h.status]!.find(([to]) => to === status)![1]}
      tone={tone}
      body={{ status }}
      fields={note}
    />
  );
  const review = (tone: "main" | "plain" | "danger") => (
    <ActionForm
      path={`/shipments/${id}/compliance`}
      label="Record review"
      tone={tone}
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
  );
  const moves = NEXT[h.status] ?? [];
  const actions: React.ComponentProps<typeof GuidePanel>["actions"] = {
    ...Object.fromEntries(moves.map(([to]) => [to, (tone: "main" | "plain" | "danger") => move(to, tone)])),
    review,
  };
  const offered = [d.guide.recommendedAction, ...d.guide.secondaryActions].map((a) => a?.key);
  const more = [
    ...moves.filter(([to]) => !offered.includes(to)).map(([to]) => move(to, "plain")),
    !done && (
      <div key="edit">
        <ActionForm
          path={`/shipments/${id}`}
          method="PUT"
          label="Edit details or report a problem"
          submit="Save"
          fields={[
            ...shipmentHeader(h),
            {
              name: "carried_by",
              label: "Carried by, if in someone's luggage",
              value: h.carried_by,
            },
            { name: "exception_note", label: "Problem, if any", type: "textarea", value: h.exception_note },
          ]}
        />
      </div>
    ),
    h.status === "preparing" && (
      <ActionForm
        key="cancel"
        path={`/shipments/${id}/status`}
        label="Cancel shipment"
        tone="danger"
        body={{ status: "cancelled" }}
        confirm={{ title: `Cancel shipment ${h.number}?`, text: "This cannot be undone.", keep: "Keep shipment" }}
        fields={note}
      />
    ),
  ].filter(Boolean);
  const lists: Record<string, [title: string, count: number, body: React.ReactNode]> = {
    lines: [
      "Products",
      d.lines.length,
      <section key="l" className="stack" id="lines">
        <h2>
          Products <span className="soft num">({d.lines.length})</span>
        </h2>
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
              tone="main"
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
      </section>,
    ],
    receipts: [
      "Receipts",
      new Set(d.receipts.map((r) => r.number)).size,
      <section key="r" className="stack" id="receipts">
        <h2>
          Receipts <span className="soft num">({new Set(d.receipts.map((r) => r.number)).size})</span>
        </h2>
        <Table
          rows={d.receipts}
          id={(r) => r.id}
          empty="Nothing counted yet. That comes after the shipment is delivered."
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
      </section>,
    ],
    costs: [
      "Costs",
      d.costs.length,
      <section key="c" className="stack wide" id="costs">
        <h2>
          Costs of this shipment <span className="soft num">({d.costs.length})</span>
        </h2>
        {included.map((t) => (
          <p key={t.number} className="soft">
            {t.number} was agreed as {INCOTERMS[t.incoterm as Incoterm].label}, so its price already includes{" "}
            {INCOTERMS[t.incoterm as Incoterm].covers.join(", ")}.
          </p>
        ))}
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
                options: (await choices()).currencies,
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
              ...(d.terms.length
                ? [
                    {
                      name: "even_so",
                      label: "Add it even so, although the price of the goods already includes it",
                      type: "checkbox" as const,
                      full: true,
                    },
                  ]
                : []),
              ...d.lines.map((l): Field => ({
                name: `manual_shares.${l.po_line_id}`,
                label: `${l.description}, USD`,
                type: "money",
                help: "Only for amounts you enter yourself.",
              })),
            ]}
          />
        )}
        <h3>Landed cost</h3>
        {run ? (
          <>
            <p>
              <Status value={run.status} /> {usd(run.purchase_minor)} goods + {usd(run.expenses_minor)} expenses ={" "}
              <span className="strong">{usd(run.total_minor)}</span>
            </p>
            <Table
              rows={d.run_lines}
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
                ...[...new Set(d.run_lines.flatMap((l) => Object.keys(l.allocated)))].map((k) => ({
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
      </section>,
    ],
    packages: [
      "Cartons",
      d.packages.length,
      <RelatedList
        key="k"
        id="packages"
        title="Cartons"
        rows={d.packages}
        rowId={(x) => x.id}
        empty="Not listed one by one. List them when you want to check each one on arrival."
        columns={[
          { label: "Number", cell: (x) => `${words(x.kind)} ${x.number}` },
          { label: "Tracking", cell: (x) => x.tracking_number },
          { label: "Weight", right: true, cell: (x) => (x.weight_g ? `${(x.weight_g / 1000).toFixed(1)} kg` : "") },
          {
            label: "Size",
            right: true,
            cell: (x) =>
              x.length_mm && x.width_mm && x.height_mm
                ? `${x.length_mm / 10} × ${x.width_mm / 10} × ${x.height_mm / 10} cm`
                : "",
          },
          { label: "Note", cell: (x) => x.note },
        ]}
      >
        {!done && (
          <ActionForm
            path={`/shipments/${id}/packages`}
            method="PUT"
            label={d.packages.length ? "Change the cartons" : "List the cartons"}
            submit="Save cartons"
            fields={[
              {
                name: "packages",
                label: "A row without a number is left out. Sizes are in millimeters.",
                type: "rows",
                addable: "Add another",
                columns: [
                  { name: "number", label: "Number", required: d.packages.length === 0 },
                  {
                    name: "kind",
                    label: "Kind",
                    type: "select",
                    value: "carton",
                    options: options(
                      ["carton", "bag", "pallet", "container"],
                      (x) => x,
                      (x) => words(x),
                    ),
                  },
                  { name: "tracking_number", label: "Tracking" },
                  { name: "weight_g", label: "Grams", type: "number", min: 0, value: 0 },
                  { name: "length_mm", label: "Length", type: "number", min: 0, value: 0 },
                  { name: "width_mm", label: "Width", type: "number", min: 0, value: 0 },
                  { name: "height_mm", label: "Height", type: "number", min: 0, value: 0 },
                  { name: "note", label: "Note" },
                ],
                rows: d.packages.length
                  ? d.packages.map((x) => ({
                      values: {
                        number: x.number,
                        kind: x.kind,
                        tracking_number: x.tracking_number,
                        weight_g: x.weight_g,
                        length_mm: x.length_mm,
                        width_mm: x.width_mm,
                        height_mm: x.height_mm,
                        note: x.note,
                      },
                    }))
                  : undefined,
              },
            ]}
          />
        )}
      </RelatedList>,
    ],
    disputes: [
      "Disputes",
      d.disputes.length,
      <Disputes
        key="x"
        rows={d.disputes}
        add={
          <OpenDispute
            lines={[
              ...Map.groupBy(
                d.receipts.filter((r) => r.damaged + r.rejected + r.missing > 0),
                (r) => r.po_line_id,
              ),
            ].map(([po_line_id, r]) => ({
              po_line_id,
              label: r[0]!.description,
              bad: r.reduce((n, x) => n + x.damaged + x.rejected + x.missing, 0),
            }))}
          />
        }
      />,
    ],
    documents: [
      "Documents",
      d.documents.length,
      <section key="d" className="stack" id="documents">
        <h2>
          Documents <span className="soft num">({d.documents.length})</span>
        </h2>
        <Documents rows={d.documents} mine={actor.userId} />
        <Upload
          ownerType="shipment"
          ownerId={id}
          kinds={kinds("commercial_invoice", "packing_list", "airway_bill", "customs", "other")}
        />
      </section>,
    ],
    history: [
      "History",
      d.history.length,
      <section key="h" className="stack" id="history">
        <h2>
          History <span className="soft num">({d.history.length})</span>
        </h2>
        <Trail rows={d.history} />
      </section>,
    ],
  };
  const shown = await relatedOf("shipment", lists);
  return (
    <div className="stack wide">
      <RecordBar
        crumbs={[["/admin/shipments", "Inbound shipments"]]}
        title={h.number}
        status={h.status}
        entity="shipment"
        pills={h.carried_by && <span className="pill">Carried by {h.carried_by}</span>}
        beside={near}
        more={more.length > 0 && more}
      />
      <Steps all={PATH} at={h.status} />
      {h.exception_note && <p className="error">Problem: {h.exception_note}</p>}
      <GuidePanel guide={d.guide} actions={actions} />
      <Facts
        items={[
          ["Supplier", d.supplier?.name],
          ["From", `${h.origin} ${h.origin_country}`],
          ["Carried by", h.carried_by],
          ["Carrier", h.carrier],
          ["Tracking number", h.tracking_number],
          ["Airway bill", h.airway_bill],
          ["Cartons", h.cartons > 0 && h.cartons],
          ["Weight", h.weight_g ? `${(h.weight_g / 1000).toFixed(1)} kg` : ""],
          ["Customs classification", h.customs_classification],
          ["Dispatched", time(h.dispatched_at)],
          ["Expected", day(h.expected_at)],
          ["Delivered", time(h.delivered_at)],
          ...detailFacts(config.fields, h.details as Values),
        ]}
      />
      <section className="stack" id="check">
        <h2>Import check</h2>
        <p>
          <Status value={d.compliance?.status ?? "pending"} />
        </p>
        {d.compliance?.notes && <p className="pre">{d.compliance.notes}</p>}
        {!done && review("plain")}
      </section>
      <Jump lists={shown.map(([k, [t, n]]) => [k, t, n])} />
      {shown.map(([k, [, , body]]) => (
        <div key={k}>{body}</div>
      ))}
    </div>
  );
}
