import Link from "next/link";
import { optionText } from "@alankara/shared/utilities/fields";
import { arrange, BUILT_IN } from "@alankara/shared/utilities/layouts";
import ActionForm from "@/components/ActionForm";
import RecordBar from "@/components/RecordBar";
import RelatedList, { Jump } from "@/components/RelatedList";
import Upload from "@/components/Upload";
import { day, Documents, Facts, kinds, money, one, Status, time, usd, words, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { beside } from "@/client/lists";
import { staffPage } from "@/client/session";
import { productList } from "../list";
import { Website } from "../page";

export const metadata = { title: "Product" };
export default async function Product({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const actor = await staffPage(),
    { id } = await params,
    s = await searchParams,
    [p, d, config, versions, near] = await Promise.all([
      api.get("/products/:id", { id }),
      api.get("/products/:id/draft", { id }),
      api.get("/config/:entity", { entity: "product" }),
      api.get("/products/:id/versions", { id }),
      beside("/admin/products", id, s, productList),
    ]);
  const live = p.web_status === "published",
    missing = d.review.checks.filter((c) => !c.ok && c.severity === "blocker"),
    first = missing[0],
    from = one(s, "from") && `&from=${encodeURIComponent(one(s, "from"))}`,
    edit = (step: string, field = "") => `/admin/products/${id}/edit?step=${step}${field && `&field=${field}`}${from}`,
    labels = (v: object) => optionText(v as Record<string, string>, config.fields),
    archived = p.status === "archived",
    soldOut = d.variants.filter((v) => v.active && v.free <= 0);

  const lists: Record<string, [title: string, count: number, body: React.ReactNode]> = {
    variants: [
      "Options",
      d.variants.length,
      <RelatedList
        key="v"
        id="variants"
        title="Options"
        rows={d.variants}
        rowId={(v) => v.id}
        empty={<Link href={edit("options")}>Choose the options</Link>}
        add={
          <Link className="btn plain" href={edit("options")}>
            Add or change
          </Link>
        }
        columns={[
          {
            label: "Option",
            cell: (v) => (
              <>
                {v.title === "Default" ? "One kind" : labels(v.attributes) || v.title}{" "}
                {!v.active && <span className="pill">Off</span>}
                <br />
                <span className="soft">{v.sku}</span>
              </>
            ),
          },
          { label: "Barcode", cell: (v) => v.barcode },
          { label: "On hand", right: true, cell: (v) => v.on_hand },
          { label: "Held", right: true, cell: (v) => v.reserved },
          { label: "For sale", right: true, cell: (v) => v.free },
          { label: "Cost", right: true, cell: (v) => usd(v.cost_minor) || "Unknown" },
          {
            label: "Price",
            right: true,
            cell: (v) =>
              v.sale_price_minor ? (
                <>
                  {usd(v.sale_price_minor)} <s className="soft">{usd(v.price_minor)}</s>
                </>
              ) : (
                usd(v.price_minor) || "Not set"
              ),
          },
        ]}
      />,
    ],
    suppliers: [
      "Suppliers",
      p.suppliers.length,
      <RelatedList
        key="s"
        id="suppliers"
        title="Suppliers"
        rows={p.suppliers}
        rowId={(x) => x.supplier_id + x.variant_id}
        empty="No supplier cost yet. It is filled in by a purchase."
        columns={[
          {
            label: "Supplier",
            cell: (x) => (
              <>
                <Link href={`/admin/suppliers/${x.supplier_id}`}>{x.supplier_name}</Link>
                <br />
                <span className="soft">{x.sku}</span>
              </>
            ),
          },
          {
            label: "Cost",
            right: true,
            cell: (x) => (
              <>
                {money(x.unit_cost_minor, x.currency)}
                <br />
                <span className="soft">{usd(x.usd)}</span>
              </>
            ),
          },
        ]}
      />,
    ],
    purchase_orders: [
      "Purchase orders",
      p.purchase_orders.length,
      <RelatedList
        key="po"
        id="purchase_orders"
        title="Purchase orders"
        rows={p.purchase_orders}
        rowId={(x) => x.id}
        empty="Not bought through the app yet."
        add={
          <Link
            className="btn plain"
            href={`/admin/purchase-orders/new?product=${id}${p.default_supplier_id ? `&supplier=${p.default_supplier_id}` : ""}`}
          >
            Order more
          </Link>
        }
        columns={[
          { label: "Order", cell: (x) => <Link href={`/admin/purchase-orders/${x.id}`}>{x.number}</Link> },
          { label: "Supplier", cell: (x) => x.supplier_name },
          { label: "Status", cell: (x) => <Status value={x.status} entity="purchase_order" /> },
          { label: "Units", right: true, cell: (x) => x.quantity },
          { label: "Made on", cell: (x) => day(x.created_at) },
        ]}
      />,
    ],
    batches: [
      "Batches",
      p.lots.length,
      <RelatedList
        key="b"
        id="batches"
        title="Batches"
        rows={p.lots}
        rowId={(l) => l.id}
        empty="Nothing received yet."
        add={
          <Link className="btn plain" href={edit("stock")}>
            Add stock
          </Link>
        }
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
            label: "Full cost",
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
      />,
    ],
    movements: [
      "Stock movements",
      p.movements.length,
      <RelatedList
        key="m"
        id="movements"
        title="Stock movements"
        rows={p.movements}
        rowId={(m) => m.id}
        empty="No movements yet."
        add={
          <Link className="btn plain" href={`/admin/inventory?q=${encodeURIComponent(d.variants[0]?.sku ?? p.name)}`}>
            Adjust stock
          </Link>
        }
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
      />,
    ],
    prices: [
      "Price history",
      p.prices.length,
      <RelatedList
        key="p"
        id="prices"
        title="Price history"
        rows={p.prices}
        rowId={(x) => x.id}
        empty="No price set yet."
        add={
          <Link className="btn plain" href={edit("price")}>
            Change price
          </Link>
        }
        columns={[
          { label: "Set on", cell: (x) => day(x.created_at) },
          { label: "SKU", cell: (x) => d.variants.find((v) => v.id === x.variant_id)?.sku },
          { label: "Price", right: true, cell: (x) => usd(x.price_minor) },
          { label: "Cost then", right: true, cell: (x) => usd(x.landed_cost_minor) },
          { label: "Reason", cell: (x) => x.reason },
        ]}
      />,
    ],
    orders: [
      "Customer orders",
      p.orders.length,
      <RelatedList
        key="o"
        id="orders"
        title="Customer orders"
        rows={p.orders}
        rowId={(x) => x.id}
        empty="Nobody has ordered it yet."
        columns={[
          { label: "Order", cell: (x) => <Link href={`/admin/orders/${x.id}`}>{x.number}</Link> },
          { label: "Status", cell: (x) => <Status value={x.status} entity="order" /> },
          { label: "Units", right: true, cell: (x) => x.quantity },
          { label: "Placed", cell: (x) => day(x.placed_at) },
        ]}
      />,
    ],
    documents: [
      "Documents",
      p.documents.filter((x) => x.kind !== "photo").length,
      <section key="d" className="stack" id="documents">
        <h2>
          Documents <span className="soft num">({p.documents.filter((x) => x.kind !== "photo").length})</span>
        </h2>
        <Documents rows={p.documents.filter((x) => x.kind !== "photo")} mine={actor.userId} />
        <Upload ownerType="product" ownerId={id} kinds={kinds("certificate", "invoice", "other")} />
      </section>,
    ],
    history: [
      "History",
      p.history.length,
      <RelatedList
        key="h"
        id="history"
        title="History"
        rows={p.history}
        rowId={(h) => h.id}
        empty="Nothing yet."
        columns={[
          { label: "When", cell: (h) => time(h.created_at) },
          { label: "What", cell: (h) => EVENTS[h.action] ?? words(h.action.replace("product.", "")) },
          { label: "Who", cell: (h) => h.actor_label },
          {
            label: "Details",
            cell: (h) => {
              const x = h.details as {
                note?: string;
                reason?: string;
                sku?: string;
                changed?: string[];
                version?: number;
              };
              return [x.version && `Version ${x.version}`, x.sku, x.changed?.map(words).join(", "), x.note, x.reason]
                .filter(Boolean)
                .join(". ");
            },
          },
        ]}
      />,
    ],
  };
  const shown = arrange(BUILT_IN.product.related, config.layouts.find((l) => l.kind === "related")?.config.items)
    .filter((x) => !x.hidden)
    .map((x) => [x.key, ...lists[x.key]!] as const);
  return (
    <div className="stack wide">
      <RecordBar
        crumbs={[["/admin/products", "Catalog"]]}
        title={p.name}
        pills={<Website p={{ ...p, edited: d.changed }} />}
        beside={near}
        more={
          <>
            <a className="btn plain" href={`/admin/products/${id}/preview`} target="_blank" rel="noopener">
              Preview
            </a>
            <ActionForm
              path={`/products/${id}/copies`}
              label="Duplicate"
              submit="Make a copy"
              go="/admin/products/{id}/edit"
              fields={[{ name: "name", label: "Name of the copy", required: true, value: `${p.name} (copy)` }]}
            />
            {live && (
              <ActionForm
                path={`/products/${id}/unpublish`}
                label="Take off the website"
                tone="danger"
                body={{ note: "" }}
                confirm={{
                  title: `Take ${p.name} off the website?`,
                  text: "Customers can no longer open it. Orders and history stay.",
                  action: "Take off",
                  keep: "Keep it",
                }}
              />
            )}
            {archived ? (
              <ActionForm path={`/products/${id}/unarchive`} label="Bring back as a draft" tone="plain" />
            ) : (
              <ActionForm
                path={`/products/${id}/archive`}
                label="Archive"
                tone="danger"
                body={{ note: "" }}
                confirm={{
                  title: `Archive ${p.name}?`,
                  text: `${live ? "It leaves your website. " : ""}Its orders, stock and history stay.`,
                  action: "Archive",
                  keep: "Keep it",
                }}
              />
            )}
          </>
        }
      >
        {live && d.live && (
          <a className="btn plain" href={`/products/${d.live.slug}`} target="_blank" rel="noopener">
            View on website
          </a>
        )}
        {!archived && (
          <Link className={`btn ${first ? "plain" : ""}`} href={edit(live || !first ? "review" : first.step)}>
            Edit
          </Link>
        )}
      </RecordBar>
      {!archived && (
        <section className="box stack tight" aria-labelledby="next">
          <h2 id="next">What&apos;s next</h2>
          {first ? (
            <>
              <p>{first.message}</p>
              <div className="row">
                <Link className="btn" href={edit(first.step, first.field)}>
                  Fix now
                </Link>
                {missing.length > 1 && <Link href={edit("review")}>See all {missing.length} missing things</Link>}
              </div>
            </>
          ) : !live ? (
            <>
              <p>The checklist is complete. Look it over once more, then publish it.</p>
              <div>
                <Link className="btn" href={edit("review")}>
                  Review and publish
                </Link>
              </div>
            </>
          ) : d.changed ? (
            <>
              <p>
                Changed and not yet public: {d.changes.map((c) => c.label.toLowerCase()).join(", ")}. Customers still
                see version {d.live?.version}.
              </p>
              <div>
                <Link className="btn" href={edit("review")}>
                  Review and publish changes
                </Link>
              </div>
            </>
          ) : soldOut.length ? (
            <>
              <p>{soldOut.map((v) => v.sku).join(", ")} shows as sold out.</p>
              <div>
                <Link className="btn" href={`/admin/purchase-orders/new?product=${id}`}>
                  Order more
                </Link>
              </div>
            </>
          ) : (
            <p>Nothing to do. Customers see version {d.live?.version}.</p>
          )}
        </section>
      )}
      <div className="cols">
        <div className="stack">
          <div className="photos">
            {d.photos.map((x) => x.url && <img key={x.document_id} src={x.url} alt={x.alt || p.name} loading="lazy" />)}
          </div>
          <p className="pre">{p.description || "No description yet."}</p>
        </div>
        <Facts
          items={[
            ["Category", d.crumbs.map((c) => c.name).join(" / ")],
            ...config.fields
              .filter((f) => (p.details as Record<string, unknown>)[f.key] !== undefined && !f.makes_variants)
              .map((f): [string, string] => [
                f.label,
                optionText({ [f.key]: (p.details as Record<string, string>)[f.key]! }, config.fields),
              ]),
            ["Brand", p.brand],
            ["Origin", p.origin_country],
            ["Customs code", p.hs_code],
            ["Import check", <Status key="c" value={p.compliance_status} />],
            ["Web address", p.slug && `/products/${p.slug}`],
            ["Shopify", p.shopify ? `In step since ${time(p.shopify.synced_at)}` : "Not there"],
          ]}
        />
      </div>
      <Jump lists={shown.map(([k, t, n]) => [k, t, n])} />
      {shown.map(([k, , , body]) => (
        <div key={k}>{body}</div>
      ))}
      {versions.length > 0 && (
        <RelatedList
          id="versions"
          title="Published versions"
          rows={versions}
          rowId={(v) => v.version}
          empty=""
          columns={[
            {
              label: "Version",
              cell: (v) => (
                <>
                  {v.version} {v.live && live && <span className="pill done">Customers see this</span>}
                </>
              ),
            },
            { label: "Published", cell: (v) => time(v.published_at) },
            { label: "By", cell: (v) => v.published_by },
            {
              label: "",
              right: true,
              cell: (v) =>
                !v.live && (
                  <ActionForm
                    path={`/products/${id}/versions/${v.version}/restore`}
                    label="Restore"
                    tone="plain"
                    go={`/admin/products/${id}/edit?step=review`}
                    confirm={{
                      title: `Put version ${v.version} back into the draft?`,
                      text: "It replaces the draft. Customers see it after you publish the changes.",
                      action: "Restore to draft",
                    }}
                  />
                ),
            },
          ]}
        />
      )}
    </div>
  );
}
const EVENTS: Record<string, string> = {
  "product.created": "Added",
  "product.updated": "Changed",
  "product.approved": "Approved",
  "product.website_published": "Published on the website",
  "product.website_unpublished": "Taken off the website",
  "product.version_restored": "Earlier version restored",
  "product.changes_discarded": "Changes discarded",
  "product.published": "Sent to Shopify",
  "price.changed": "Price changed",
  "document.uploaded": "File added",
};
