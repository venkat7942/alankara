import Link from "next/link";
import { arrange, BUILT_IN, type LayoutKind } from "@alankara/shared/utilities/layouts";
import Arrange from "@/components/Arrange";
import ForWhat, { entityOf } from "@/components/ForWhat";
import { Head, one, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Forms and lists" };
const PARTS: [LayoutKind, string, string][] = [
  ["form", "Sections of the form", "A section with a mandatory field is always shown."],
  ["list", "Columns of the list", "Columns that stock, money or publishing depend on always stay."],
  ["related", "Lists on the record", "Records that belong to it, from top to bottom."],
];
export default async function Layouts({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const entity = entityOf(one(await searchParams, "for")),
    { fields, layouts } = await api.get("/config/:entity", { entity });
  return (
    <div className="stack wide">
      <Head title="Forms and lists" />
      <ForWhat path="/admin/settings/layouts" at={entity} />
      {PARTS.map(([kind, title, text]) => {
        const own = kind === "form" ? [...new Set(fields.map((f) => f.section))] : [],
          parts = [
            ...BUILT_IN[entity][kind].filter((p) => kind !== "form" || own.includes(p.key)),
            ...own.filter((n) => !BUILT_IN[entity].form.some((p) => p.key === n)).map((n) => ({ key: n, label: n })),
          ];
        return (
          <section key={kind} className="stack tight">
            <h2>{title}</h2>
            <p className="soft">{text}</p>
            {parts.length ? (
              <Arrange
                hides
                method="PUT"
                label={title}
                path="/config/layouts"
                body={{ entity, kind }}
                entries={arrange(parts, layouts.find((l) => l.kind === kind)?.config.items).map((p) => ({
                  id: p.key,
                  name: p.label,
                  label: p.label,
                  hidden: p.hidden,
                  locked: p.locked,
                }))}
              />
            ) : (
              <p>
                It has no fields of its own yet.{" "}
                <Link href={`/admin/settings/fields/new?for=${entity}`}>Add a field</Link>
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
