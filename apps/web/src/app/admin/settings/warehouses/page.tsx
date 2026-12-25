import ActionForm from "@/components/ActionForm";
import { choices } from "@/components/options";
import { addressFields, addressText, Head, Table } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Warehouses" };
export default async function Warehouses() {
  await staffPage();
  const [d, { bins, warehouses }] = await Promise.all([api.get("/settings"), choices()]);
  return (
    <div className="stack">
      <Head title="Warehouses" />
      <Table
        rows={d.warehouses}
        id={(w) => w.id}
        empty="Add your US warehouse first."
        columns={[
          {
            label: "Warehouse",
            cell: (w) => (
              <>
                {w.name} {w.is_default && <span className="pill">Default</span>}
                <br />
                <span className="soft">{w.code}</span>
              </>
            ),
          },
          { label: "Address", cell: (w) => <span className="pre">{addressText(w.address)}</span> },
          {
            label: "Bins",
            cell: (w) =>
              bins
                .filter((b) => b.warehouse_id === w.id)
                .map((b) => b.label.replace(`${w.code} `, ""))
                .join(", "),
          },
        ]}
      />
      <div className="row">
        <ActionForm
          path="/settings/warehouses"
          label="Add warehouse"
          fields={[
            { name: "name", label: "Name", required: true },
            { name: "code", label: "Short code", required: true, placeholder: "PHX" },
            ...addressFields({ country: "US" }),
            { name: "is_default", label: "Use for new orders", type: "checkbox" },
          ]}
        />
        {d.warehouses.length > 0 && (
          <ActionForm
            path="/settings/bins"
            label="Add bin"
            fields={[
              {
                name: "warehouse_id",
                label: "Warehouse",
                type: "select",
                options: warehouses,
                value: d.warehouses[0]?.id,
                required: true,
              },
              { name: "rack", label: "Rack" },
              { name: "code", label: "Bin code", required: true },
            ]}
          />
        )}
      </div>
    </div>
  );
}
