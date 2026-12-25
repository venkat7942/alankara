import Link from "next/link";
import Arrange from "@/components/Arrange";
import ForWhat, { entityOf, KIND_NAMES } from "@/components/ForWhat";
import { Head, one, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { KIND_WORDS } from "./kinds";
export const metadata = { title: "Fields" };
export default async function Fields({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const entity = entityOf(one(await searchParams, "for")),
    { fields } = await api.get("/config/:entity", { entity }),
    sections = [...new Set(fields.map((f) => f.section))];
  return (
    <div className="stack wide">
      <Head title="Fields">
        <Link className="btn" href={`/admin/settings/fields/new?for=${entity}`}>
          Add a field
        </Link>
      </Head>
      <ForWhat path="/admin/settings/fields" at={entity} />
      <p className="soft">
        A field you add or change here appears at once in the form, the record
        {entity === "product" ? ", the website and its filters" : ""} of {KIND_NAMES[entity].toLowerCase()}. Switching
        one off keeps every answer already given.
      </p>
      {!fields.length && (
        <p>
          No fields of your own yet. <Link href={`/admin/settings/fields/new?for=${entity}`}>Add the first one</Link>
        </p>
      )}
      {sections.map((name) => (
        <section key={name} className="stack">
          <h2>{name}</h2>
          <Arrange
            label={name}
            path="/config/fields/order"
            entries={fields
              .filter((f) => f.section === name)
              .map((f) => ({
                id: f.id,
                name: f.label,
                label: (
                  <>
                    <Link href={`/admin/settings/fields/${f.id}?for=${entity}`}>{f.label}</Link>{" "}
                    <span className="soft">
                      {KIND_WORDS[f.kind]}
                      {f.choices.length ? `, ${f.choices.filter((c) => c.active).length} choices` : ""}
                      {f.makes_variants ? ", makes options" : ""}
                      {f.all_categories || entity !== "product"
                        ? ""
                        : `, in ${f.categories.length} ${f.categories.length === 1 ? "category" : "categories"}`}
                    </span>{" "}
                    {f.required && <span className="pill">Mandatory</span>}{" "}
                    {f.show_as_filter && <span className="pill">Filter</span>}{" "}
                    {!f.active && <span className="pill stop">Off</span>}
                  </>
                ),
              }))}
          />
        </section>
      ))}
    </div>
  );
}
