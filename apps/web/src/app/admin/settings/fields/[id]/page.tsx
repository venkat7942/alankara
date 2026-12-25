import { notFound } from "next/navigation";
import ActionForm, { type Field } from "@/components/ActionForm";
import Arrange from "@/components/Arrange";
import { entityOf } from "@/components/ForWhat";
import { Head, one, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import FieldForm from "../FieldForm";
export const metadata = { title: "Field" };
export default async function EditField({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  await staffPage();
  const { id } = await params,
    entity = entityOf(one(await searchParams, "for")),
    [{ fields }, categories] = await Promise.all([api.get("/config/:entity", { entity }), api.get("/categories")]),
    f = fields.find((x) => x.id === id);
  if (!f) notFound();
  const colors = f.key === "color" || f.choices.some((c) => c.swatch),
    choice = (c?: (typeof f.choices)[number]): Field[] => [
      { name: "label", label: "Text", required: true, value: c?.label },
      ...(colors ? [{ name: "swatch", label: "Color code", value: c?.swatch, placeholder: "#8a1538" } as Field] : []),
      { name: "active", label: "Can be chosen", type: "checkbox", value: c?.active ?? true },
    ];
  return (
    <div className="stack wide">
      <Head title={f.label} back={[`/admin/settings/fields?for=${entity}`, "Fields"]} />
      {["choice", "multi_choice"].includes(f.kind) && (
        <section className="stack">
          <div className="row between">
            <h2>Choices</h2>
            <ActionForm
              path={`/config/fields/${id}/choices`}
              label="Add a choice"
              submit="Add choice"
              fields={choice()}
            />
          </div>
          {!f.choices.length && <p>Add the first choice, so that this field can be answered.</p>}
          <Arrange
            label="Choices"
            path="/config/choices/order"
            entries={f.choices.map((c) => ({
              id: c.id,
              name: c.label,
              label: (
                <div className="stack tight">
                  <span className="row">
                    {c.swatch && <i className="dot" style={{ background: c.swatch }} />}
                    {c.label} {!c.active && <span className="pill stop">Off</span>}
                  </span>
                  <ActionForm
                    path={`/config/fields/${id}/choices/${c.id}`}
                    method="PUT"
                    label={`Change ${c.label}`}
                    submit="Save choice"
                    body={{ group_value: c.group_value, swatch: c.swatch }}
                    fields={choice(c)}
                  />
                </div>
              ),
            }))}
          />
        </section>
      )}
      <FieldForm key={f.id} entity={entity} first={f} others={fields} categories={categories} />
    </div>
  );
}
