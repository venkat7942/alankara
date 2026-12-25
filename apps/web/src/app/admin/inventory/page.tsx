import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { choices } from "@/components/options";
import { Find, Head, one, pageOf, Pages, Section, Table, Tabs, time, words, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Stock" };
const LEVELS: Record<string, string | undefined> = {
  ok: "enough in stock",
  low: "running low",
  out: "out of stock",
};
export default async function Inventory({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const s = await searchParams,
    q = one(s, "q"),
    low = one(s, "low") === "1",
    level = one(s, "level"),
    moves = one(s, "low") === "moves";
  const query = { search: q, page: pageOf(s) },
    [list, log, { variants: products, bins }] = await Promise.all([
      api.get("/inventory/stock", { query: { ...query, low: low ? 1 : "", level } }),
      moves ? api.get("/inventory/movements", { query }) : null,
      choices(),
    ]);
  return (
    <div className="stack">
      <Head title="Stock" />
      <div className="row">
        <ActionForm
          once
          path="/inventory/adjustments"
          label="Correct a count"
          submit="Save correction"
          done="Stock corrected."
          body={{ write_off: false }}
          fields={[
            { name: "variant_id", label: "Product", type: "select", options: products, required: true },
            { name: "bin_id", label: "Bin", type: "select", options: bins, required: true },
            { name: "quantity", label: "Units to add, or minus units to take away", type: "number", required: true },
            {
              name: "unit_cost_minor",
              label: "Cost per unit in USD (optional)",
              type: "money",
              help: "Only for units you add. Left empty, the current cost is used.",
            },
            { name: "reason", label: "Reason", required: true },
          ]}
        />
        <ActionForm
          once
          path="/inventory/adjustments"
          label="Write off stock"
          submit="Write off"
          tone="danger"
          done="Written off."
          body={{ write_off: true }}
          confirm={{
            title: "Write off this stock?",
            text: "The units leave your stock and the loss goes to Books.",
            keep: "Keep stock",
          }}
          fields={[
            { name: "variant_id", label: "Product", type: "select", options: products, required: true },
            { name: "bin_id", label: "Bin", type: "select", options: bins, required: true },
            {
              name: "quantity",
              label: "Units, as a minus number",
              type: "number",
              max: -1,
              required: true,
              placeholder: "-2",
            },
            { name: "reason", label: "Reason", required: true },
          ]}
        />
        <ActionForm
          once
          path="/inventory/transfers"
          label="Move stock"
          submit="Move"
          done="Moved."
          fields={[
            { name: "variant_id", label: "Product", type: "select", options: products, required: true },
            { name: "from_bin_id", label: "From bin", type: "select", options: bins, required: true },
            { name: "to_bin_id", label: "To bin", type: "select", options: bins, required: true },
            { name: "quantity", label: "Units", type: "number", min: 1, required: true },
          ]}
        />
      </div>
      <Tabs
        path="/admin/inventory"
        name="low"
        value={one(s, "low")}
        options={[
          ["", "All stock"],
          ["1", "Low stock and reorder"],
          ["moves", "Movements"],
        ]}
      />
      <Find value={q} label={moves ? "SKU" : "Name, SKU or scan a barcode"} keep={{ low: one(s, "low"), level }} />
      {LEVELS[level] && (
        <p role="status">
          <span className="strong">Only: {LEVELS[level]}</span> <Link href="/admin/inventory">Show all</Link>
        </p>
      )}
      {log ? (
        <Section title="Every movement, newest first">
          <Table
            rows={log.rows}
            id={(m) => m.id}
            empty="No movements."
            columns={[
              { label: "When", cell: (m) => time(m.created_at) },
              {
                label: "What",
                cell: (m) => (
                  <>
                    {words(m.type)}
                    <br />
                    <span className="soft">{m.reason}</span>
                  </>
                ),
              },
              { label: "SKU", cell: (m) => m.sku },
              { label: "Batch", cell: (m) => m.batch_number },
              { label: "Bin", cell: (m) => m.bin },
              { label: "Units", right: true, cell: (m) => (m.quantity > 0 ? `+${m.quantity}` : m.quantity) },
            ]}
          />
        </Section>
      ) : (
        <Table
          rows={list.rows}
          id={(r) => r.variant_id + r.warehouse}
          empty={low ? "Nothing is low." : "No stock yet. Receive a shipment to add it."}
          columns={[
            {
              label: "Product",
              cell: (r) => (
                <>
                  <Link href={`/admin/products/${r.product_id}`}>{r.name}</Link>
                  <br />
                  <span className="soft">
                    {r.sku}
                    {r.title !== "Default" && `, ${r.title}`}
                  </span>
                </>
              ),
            },
            {
              label: "Where",
              cell: (r) => (
                <>
                  {r.warehouse}
                  <br />
                  <span className="soft">{r.bins}</span>
                </>
              ),
            },
            { label: "On hand", right: true, cell: (r) => r.on_hand },
            { label: "Reserved", right: true, cell: (r) => r.reserved },
            {
              label: "Free",
              right: true,
              cell: (r) => <span className={r.available <= r.reorder_level ? "error" : "strong"}>{r.available}</span>,
            },
            { label: "On order", right: true, cell: (r) => r.incoming },
            {
              label: "Suggested order",
              cell: (r) => {
                const n =
                  r.available + r.incoming <= r.reorder_level
                    ? Math.max(r.reorder_quantity, r.reorder_level - r.available - r.incoming)
                    : 0;
                return (
                  n > 0 && (
                    <ActionForm
                      path="/requisitions"
                      label={`Request ${n}`}
                      tone="plain"
                      done="Requested. See Suppliers, Ideas and quotes."
                      body={{
                        variant_id: r.variant_id,
                        quantity: n,
                        reason: `Free stock ${r.available}, warning level ${r.reorder_level}`,
                      }}
                    />
                  )
                );
              },
            },
          ]}
        />
      )}
      <Pages path="/admin/inventory" search={s} more={log ? log.more : list.more} />
    </div>
  );
}
