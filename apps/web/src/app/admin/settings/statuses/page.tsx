import ActionForm from "@/components/ActionForm";
import { Head, one, Status, Table, words, type Search } from "@/components/ui";
import Link from "next/link";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Status words" };
const PRODUCT = ["draft", "published", "coming_soon", "unpublished"].map((status) => ({ entity: "product", status }));
export default async function Statuses({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const wanted = one(await searchParams, "for"),
    { labels, known } = await api.get("/config/statuses"),
    all = [...PRODUCT, ...known],
    entities = [...new Set(all.map((x) => x.entity))],
    at = entities.find((e) => e === wanted) ?? "product";
  return (
    <div className="stack">
      <Head title="Status words" />
      <nav className="tabs" aria-label="Kind of record">
        {entities.map((e) => (
          <Link key={e} href={`/admin/settings/statuses?for=${e}`} aria-current={e === at ? "page" : undefined}>
            {words(e)}
          </Link>
        ))}
      </nav>
      <p className="soft">
        You choose the word and the color. Which status may follow which is fixed, because stock and money are booked
        with it.
      </p>
      <Table
        rows={all.filter((x) => x.entity === at)}
        id={(x) => x.status}
        empty=""
        columns={[
          { label: "Status", cell: (x) => words(x.status) },
          { label: "You see", cell: (x) => <Status value={x.status} entity={x.entity} /> },
          {
            label: "",
            cell: (x) => {
              const own = labels.find((l) => l.entity === x.entity && l.status === x.status);
              return (
                <ActionForm
                  path="/config/status-labels"
                  method="PUT"
                  label={`Change ${words(x.status).toLowerCase()}`}
                  submit="Save word"
                  body={x}
                  fields={[
                    {
                      name: "label",
                      label: "Your word",
                      value: own?.label,
                      placeholder: words(x.status),
                      help: "Empty: back to the original.",
                    },
                    {
                      name: "tone",
                      label: "Color",
                      type: "select",
                      required: true,
                      value: own?.tone ?? "plain",
                      options: [
                        { value: "plain", label: "Grey" },
                        { value: "wait", label: "Yellow, waiting" },
                        { value: "done", label: "Green, done" },
                        { value: "stop", label: "Red, stopped" },
                      ],
                    },
                  ]}
                />
              );
            },
          },
        ]}
      />
    </div>
  );
}
