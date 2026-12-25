import Link from "next/link";
import ActionForm, { type Field } from "@/components/ActionForm";
import Arrange from "@/components/Arrange";
import { RecordPicture } from "@/components/Picture";
import { Head } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import type { Answer } from "@alankara/shared/dto/answers";
export const metadata = { title: "Categories" };
type Row = Answer<"/categories">[number];
const fields = (mains: Row[], c?: Partial<Row>): Field[] => [
  { name: "name", label: "Name", required: true, value: c?.name },
  { name: "name_local", label: "Name in Telugu", value: c?.name_local },
  {
    name: "parent_id",
    label: "Stands under",
    type: "select",
    empty: "Nothing, it is a main category",
    value: c?.parent_id,
    options: mains.filter((m) => m.id !== c?.id).map((m) => ({ value: m.id, label: m.name })),
  },
  { name: "slug", label: "Web address", value: c?.slug, help: "Empty: made from the name." },
  { name: "sku_prefix", label: "SKUs start with", value: c?.sku_prefix, placeholder: "SAR" },
  { name: "hs_code", label: "Usual customs code (HS)", value: c?.hs_code },
  { name: "description", label: "Text on its page", type: "textarea", value: c?.description },
  { name: "show_on_site", label: "Show on the website", type: "checkbox", value: c?.show_on_site ?? true },
  { name: "featured", label: "Show on the home page", type: "checkbox", value: c?.featured ?? false },
  { name: "active", label: "Can be chosen for new products", type: "checkbox", value: c?.active ?? true },
];
export default async function Categories() {
  await staffPage();
  const [all, { pictures, owner_id }] = await Promise.all([api.get("/categories"), api.get("/website")]),
    mains = all.filter((c) => !c.parent_id);
  const entry = (c: Row) => ({
    id: c.id,
    name: c.name,
    label: (
      <div className="stack tight">
        <span>
          <b>{c.name}</b> <span className="soft">{c.name_local}</span> {!c.active && <span className="pill">Off</span>}{" "}
          {!c.show_on_site && <span className="pill">Not on the website</span>}{" "}
          <Link href={`/admin/products?category=${c.id}`}>
            {c.products} {c.products === 1 ? "product" : "products"}
          </Link>
        </span>
        <ActionForm
          path={`/categories/${c.id}`}
          method="PUT"
          label={`Edit ${c.name}`}
          submit="Save category"
          fields={fields(mains, c)}
        />
        <details>
          <summary>{c.image_path ? "Picture" : "Add a picture"}</summary>
          <RecordPicture
            path={`/categories/${c.id}`}
            body={c}
            value={c.image_path}
            pictures={pictures}
            owner={owner_id}
          />
        </details>
      </div>
    ),
  });
  return (
    <div className="stack wide">
      <Head title="Categories">
        <ActionForm
          path="/categories"
          label="Add a category"
          submit="Add category"
          tone="main"
          fields={fields(mains)}
        />
      </Head>
      <p className="soft">
        Their order here is their order on the website. Which details a category asks for is set under{" "}
        <Link href="/admin/settings/fields">Configurations</Link>.
      </p>
      <section className="stack">
        <h2>Main categories</h2>
        <Arrange label="Main categories" path="/categories/order" entries={mains.map(entry)} />
      </section>
      {mains.map((m) => (
        <section key={m.id} className="stack" id={m.slug}>
          <h2>{m.name}</h2>
          <Arrange
            label={`Categories under ${m.name}`}
            path="/categories/order"
            entries={all.filter((c) => c.parent_id === m.id).map(entry)}
          />
        </section>
      ))}
    </div>
  );
}
