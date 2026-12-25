import { Head, one, Section, type Search } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import Link from "next/link";
import Batches from "./Batches";
import Maker from "./Maker";
export const metadata = { title: "Demo data" };
export default async function DemoData({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const d = await api.get("/demo"),
    id = one(await searchParams, "batch"),
    open = d.batches.find((b) => b.id === id),
    records = open && (await api.get("/demo/batches/:id", { id: open.id })),
    live = d.batches.filter((b) => b.status !== "removed");
  return (
    <div className="stack wide">
      <Head title="Demo data" />
      {d.problem ? (
        <p>{d.problem}</p>
      ) : (
        <>
          <p>
            Fills this practice shop with sample suppliers, products and orders. Nothing leaves it: no email, no
            payment, no shipping label. Every record that is made can be removed again, and your own records stay.
          </p>
          <Section title="Sample data in this shop">
            <Batches rows={live} open={open?.id ?? ""} />
          </Section>
          {records && (
            <Section title={`Records of ${records.label}`} id="records">
              {records.groups.length ? (
                records.groups.map((g) => (
                  <details key={g.table}>
                    <summary>
                      {g.label} ({g.rows.length})
                    </summary>
                    <ul>
                      {g.rows.map((r) => (
                        <li key={r.id}>{r.path ? <Link href={r.path}>{r.name}</Link> : r.name}</li>
                      ))}
                    </ul>
                  </details>
                ))
              ) : (
                <p className="soft">No records.</p>
              )}
            </Section>
          )}
          <Section title="Make a set">
            {live.some((b) => b.kind === "catalog") ? (
              <p>There is a set already. Remove it first, then make a new one.</p>
            ) : (
              <Maker warehouses={d.warehouses} categories={d.categories} />
            )}
          </Section>
          <Section title="Business simulation">
            <p>
              Plays 15 situations from purchase to refund and compares each result.{" "}
              <Link href="/admin/reports/readiness">Open Business readiness</Link>
            </p>
          </Section>
        </>
      )}
    </div>
  );
}
