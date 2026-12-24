import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { productFields, variantFields } from "@/components/productFields";
import {
  day,
  Documents,
  Facts,
  Head,
  kinds,
  money,
  Photos,
  Section,
  Status,
  Table,
  time,
  usd,
  words,
} from "@/components/ui";
import Upload from "@/components/Upload";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { photoLinks } from "@/services/admin";
export default async function Product({ params }: { params: Promise<{ id: string }> }) {
  const actor = await staffPage(),
    { id } = await params;
  const d = await read(actor, async (tx) => {
    const p = await base.find(tx, "products", { id });
    if (!p) return null;
    const variants = await base.list(tx, "variants", { product_id: id }, "sku");
    return {
      p,
      variants,
      stock: await base.list(tx, "variant_stock", { variant_id: variants.map((v) => v.id) }),
      docs: await base.list(tx, "documents", { owner_type: "product", owner_id: id, uploaded: true }, "sort"),
      suppliers: await views.supplierPrices(tx, { product: id }),
      lots: await views.lots(tx, id),
      moves: (await views.movements(tx, { product: id })).rows.slice(0, 15),
      prices: await base.list(tx, "price_history", { variant_id: variants.map((v) => v.id) }, "id", true, 20),
      link: await base.find(tx, "integration_mappings", { entity: "product", internal_id: id }),
    };
  });
  if (!d) notFound();
  const { p } = d,
    photos = d.docs.filter((x) => x.kind === "photo"),
    free = (v: string) => d.stock.filter((s) => s.variant_id === v).reduce((n, s) => n + (s.available ?? 0), 0),
    held = (v: string) => d.stock.filter((s) => s.variant_id === v).reduce((n, s) => n + s.on_hand, 0);
  return (
    <div className="stack wide">
      <Head title={p.name} back={["/admin/products", "Products"]} status={p.status}>
        <ActionForm
          path={`/products/${id}/publish`}
          label={d.link ? "Update in Shopify" : "Publish to Shopify"}
          done="Queued for Shopify. The result shows on the Shopify page."
        />
      </Head>
      <p className="pre">{p.description}</p>
      <Facts
        items={[
          ["Category", p.category],
          ["Origin", p.origin_country],
          ["Customs code", p.hs_code],
          [
            "Import compliance",
            <>
              <Status value={p.compliance_status} />
              <br />
              <span className="soft">{p.compliance_notes}</span>
            </>,
          ],
          ["Shopify", d.link ? `Published, last sync ${time(d.link.synced_at)}` : "Not published"],
        ]}
      />
      <ActionForm
        path={`/products/${id}`}
        method="PUT"
        label="Edit product"
        submit="Save product"
        fields={productFields(p)}
      />
      <Section title="Variants">
        <Table
          rows={d.variants}
          id={(v) => v.id}
          empty="Add a variant with its own SKU."
          columns={[
            {
              label: "SKU",
              cell: (v) => (
                <>
                  {v.sku}
                  <br />
                  <span className="soft">{v.barcode}</span>
                </>
              ),
            },
            {
              label: "Variant",
              cell: (v) => (
                <>
                  {v.title}
                  <br />
                  <span className="soft">
                    {Object.entries(v.attributes)
                      .map(([k, x]) => `${k}: ${x}`)
                      .join(", ")}
                  </span>
                </>
              ),
            },
            { label: "On hand", right: true, cell: (v) => held(v.id) },
            { label: "Free", right: true, cell: (v) => free(v.id) },
            { label: "Price", right: true, cell: (v) => usd(v.price_minor) || "Not set" },
            {
              label: "",
              cell: (v) => (
                <ActionForm
                  path={`/products/${id}/variants/${v.id}`}
                  method="PUT"
                  label="Edit"
                  submit="Save variant"
                  fields={variantFields(v)}
                />
              ),
            },
          ]}
        />
        <div className="row">
          <ActionForm
            path={`/products/${id}/variants`}
            label="Add variant"
            submit="Save variant"
            fields={variantFields()}
          />
          <Link className="btn plain" href="/admin/pricing">
            Set prices
          </Link>
        </div>
      </Section>
      <Section title="Photos">
        <Photos rows={photos} urls={await photoLinks(photos.map((x) => x.path))} />
        <Upload ownerType="product" ownerId={id} kinds={kinds("photo")} />
      </Section>
      <div className="cols">
        <div className="stack wide">
          <Section title="Batches">
            <Table
              rows={d.lots}
              id={(l) => l.id}
              empty="Nothing received yet."
              columns={[
                {
                  label: "Batch",
                  cell: (l) => (
                    <>
                      {l.batch_number}
                      <br />
                      <span className="soft">{l.sku}</span>
                    </>
                  ),
                },
                { label: "Received", cell: (l) => day(l.received_at) },
                { label: "Supplier", cell: (l) => l.supplier },
                { label: "Bin", cell: (l) => l.bins },
                { label: "On hand", right: true, cell: (l) => l.on_hand },
                {
                  label: "Landed cost",
                  right: true,
                  cell: (l) => (
                    <>
                      {usd(l.unit_cost_minor)}
                      <br />
                      <span className="soft">{l.cost_status}</span>
                    </>
                  ),
                },
              ]}
            />
          </Section>
          <Section title="Stock movements">
            <Table
              rows={d.moves}
              id={(m) => m.id}
              empty="No movements yet."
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
                { label: "Units", right: true, cell: (m) => (m.quantity > 0 ? `+${m.quantity}` : m.quantity) },
              ]}
            />
          </Section>
        </div>
        <div className="stack wide">
          <Section title="Suppliers">
            <Table
              rows={d.suppliers}
              id={(s) => s.supplier_id + s.variant_id}
              empty="No supplier cost yet."
              columns={[
                {
                  label: "Supplier",
                  cell: (s) => (
                    <>
                      {s.supplier_name}
                      <br />
                      <span className="soft">{s.sku}</span>
                    </>
                  ),
                },
                {
                  label: "Cost",
                  right: true,
                  cell: (s) => (
                    <>
                      {money(s.unit_cost_minor, s.currency)}
                      <br />
                      <span className="soft">{usd(s.usd)}</span>
                    </>
                  ),
                },
              ]}
            />
          </Section>
          <Section title="Price history">
            <Table
              rows={d.prices}
              id={(x) => x.id}
              empty="No price set yet."
              columns={[
                { label: "Set on", cell: (x) => day(x.created_at) },
                { label: "Price", right: true, cell: (x) => usd(x.price_minor) },
                { label: "Cost then", right: true, cell: (x) => usd(x.landed_cost_minor) },
                {
                  label: "Margin",
                  right: true,
                  cell: (x) =>
                    x.contribution_margin_bp == null ? "" : `${(x.contribution_margin_bp / 100).toFixed(1)}%`,
                },
              ]}
            />
          </Section>
          <Section title="Documents">
            <Documents rows={d.docs.filter((x) => x.kind !== "photo")} mine={actor.userId} />
          </Section>
        </div>
      </div>
    </div>
  );
}
