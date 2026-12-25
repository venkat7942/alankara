import { notFound } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import { Table, time } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import Editor from "./Editor";
type Props = { params: Promise<{ key: string }> };
export const metadata = { title: "Edit website" };
export default async function WebsitePart({ params }: Props) {
  await staffPage();
  const { key } = await params,
    [site, versions, categories, collections, config] = await Promise.all([
      api.get("/website"),
      api.get("/website/:key/versions", { key }),
      api.get("/categories"),
      api.get("/collections"),
      api.get("/config/:entity", { entity: "product" }),
    ]),
    part = site.parts.find((p) => p.key === key);
  if (!part) notFound();
  const targets = [
    { label: "Home page", value: "/" },
    { label: "All products", value: "/shop" },
    { label: "All collections", value: "/collections" },
    ...collections
      .filter((c) => c.show_on_site)
      .map((c) => ({ label: `Collection: ${c.name}`, value: `/collections/${c.slug}` })),
    ...categories
      .filter((c) => c.show_on_site && c.active)
      .map((c) => ({ label: `Category: ${c.name}`, value: `/shop/${c.slug}` })),
    ...site.parts
      .filter((p) => p.kind === "page")
      .map((p) => ({
        label: `Page: ${p.title}${p.state === "empty" ? " (shown once it has text)" : ""}`,
        value: `/pages/${p.key}`,
      })),
    { label: "Track an order", value: "/track" },
    { label: "Search", value: "/search" },
    { label: "Wishlist", value: "/wishlist" },
  ];
  return (
    <div className="stack wide">
      <Editor
        key={key}
        part={part}
        owner={site.owner_id}
        pictures={site.pictures}
        targets={targets}
        collections={collections.map((c) => ({ value: c.slug, label: `${c.name} (${c.products})` }))}
        fields={config.fields.filter((f) => f.show_as_filter && f.active).map((f) => ({ key: f.key, label: f.label }))}
      />
      <section className="stack" id="versions">
        <h2>Published versions</h2>
        <Table
          rows={versions}
          id={(v) => v.version}
          empty="Not published yet."
          columns={[
            {
              label: "Version",
              cell: (v) => (
                <>
                  {v.version} {v.live && <span className="pill done">Customers see this</span>}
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
                    path={`/website/${key}/versions/${v.version}/restore`}
                    label="Restore"
                    tone="plain"
                    confirm={{
                      title: `Put version ${v.version} back into the draft?`,
                      text: "It replaces your draft. Customers see it after you publish.",
                      action: "Restore to draft",
                      keep: "Keep my draft",
                    }}
                  />
                ),
            },
          ]}
        />
      </section>
    </div>
  );
}
