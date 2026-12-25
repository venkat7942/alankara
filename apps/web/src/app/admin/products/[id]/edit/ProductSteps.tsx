"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Editor, FieldRow } from "@alankara/shared/dto/catalog";
import { showValue } from "@alankara/shared/utilities/fields";
import { send } from "@/client/send";
import { useConfirm } from "@/components/ConfirmDialog";
import { Answer } from "@/components/DetailsForm";
import Stepper, { type Step } from "@/components/Stepper";
import CategoryStep from "./CategoryStep";
import DetailsStep from "./DetailsStep";
import OptionsStep from "./OptionsStep";
import PhotosStep from "./PhotosStep";
import PriceStep from "./PriceStep";
import ReviewStep from "./ReviewStep";
import StockStep from "./StockStep";
import WebsiteStep from "./WebsiteStep";
import { useDraft, type Draft } from "./useDraft";

export type Category = {
  id: string;
  parent_id: string | null;
  name: string;
  name_local: string;
  active: boolean;
};
export type Setup = {
  fields: FieldRow[];
  sections?: { key: string; hidden: boolean }[];
  categories: Category[];
  collections: { id: string; name: string; kind: string; show_on_site: boolean }[];
  units: { value: string; label: string }[];
  bins: { id: string; label: string }[];
  products: { id: string; name: string }[];
  lowStockAt: number;
  feeBp: number;
  feeFixed: number;
  shipping: number;
  sells: boolean;
};
export type Part = {
  draft: Draft;
  setup: Setup;
  /** The fields of the chosen category. */
  fields: FieldRow[];
  open: (step: string, field?: string) => void;
};
export { Answer, showValue };

const LABELS: Record<string, string> = {
  category: "Category",
  details: "Details",
  photos: "Photos",
  options: "Options",
  price: "Cost and price",
  stock: "Stock",
  website: "Website",
  review: "Review",
};
const ORDER = Object.keys(LABELS);
const PARTS = {
  category: CategoryStep,
  details: DetailsStep,
  photos: PhotosStep,
  options: OptionsStep,
  price: PriceStep,
  stock: StockStep,
  website: WebsiteStep,
  review: ReviewStep,
} as const;

export default function ProductSteps({
  first,
  startAt,
  startField,
  from,
  ...setup
}: Setup & { first: Editor; startAt: string; startField: string; from: string }) {
  const router = useRouter(),
    draft = useDraft(first),
    [ask, dialog] = useConfirm(),
    [busy, setBusy] = useState(""),
    [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const suggested = first.review.steps.find((s) => ["not_started", "in_progress", "needs_attention"].includes(s.state)),
    [at, setAt] = useState(ORDER.includes(startAt) ? startAt : (suggested?.key ?? "review")),
    [field, setField] = useState(startField),
    [reviewed, setReviewed] = useState(startAt === "review" || Boolean(startField)),
    title = useRef<HTMLHeadingElement>(null),
    moved = useRef(false);
  const { data, save } = draft,
    category = draft.get("category_id"),
    tree = setup.categories,
    line: string[] = [];
  for (
    let c = tree.find((x) => x.id === category);
    c && !line.includes(c.id);
    c = tree.find((x) => x.id === c!.parent_id)
  )
    line.push(c.id);
  // The fields follow the category at once, before the server has saved it.
  const fields = setup.fields
    .filter((f) => f.all_categories || f.categories.some((c) => line.includes(c.category_id)))
    .map((f) => ({
      ...f,
      required: f.required || f.categories.some((c) => c.required && line.includes(c.category_id)),
    }));

  function open(step: string, to = "") {
    void save();
    setNote(null);
    setField(to);
    if (at === "review" || step === "review") setReviewed(true);
    moved.current = true;
    setAt(step);
    const q = new URLSearchParams(location.search);
    q.set("step", step);
    if (to) q.set("field", to);
    else q.delete("field");
    window.history.pushState(null, "", `?${q}`);
  }
  // The browser's own Back button moves between steps too.
  useEffect(() => {
    const back = () => {
      const q = new URLSearchParams(location.search),
        step = q.get("step") ?? "";
      if (ORDER.includes(step)) {
        setAt(step);
        setField(q.get("field") ?? "");
      }
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  // "Fix now" lands on the very field. A plain change of step lands on its title.
  useEffect(() => {
    const target = field && document.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`);
    if (target) {
      target.scrollIntoView({ block: "center" });
      (target.matches("input, select, textarea, button, [tabindex]")
        ? target
        : target.querySelector<HTMLElement>("input, select, textarea, button")
      )?.focus();
    } else if (moved.current) title.current?.focus();
  }, [at, field]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [save]);

  const steps: Step[] = data.review.steps.map((s) => ({ ...s, label: LABELS[s.key]! })),
    here = steps.find((s) => s.key === at)!,
    n = ORDER.indexOf(at),
    Body = PARTS[at as keyof typeof PARTS],
    record = `/admin/products/${draft.id}${from ? `?from=${encodeURIComponent(from)}` : ""}`,
    listed = data.product.web_status === "published";
  const exit = async () => {
    if (await save()) router.push(record);
  };
  async function publish(mode?: "sell" | "coming_soon") {
    if (!(await save())) return;
    const soon = mode === "coming_soon";
    if (
      !(await ask(
        mode
          ? {
              title: soon ? `Show ${draft.get("name")} as Coming Soon?` : `Approve and publish ${draft.get("name")}?`,
              text: soon
                ? "Customers will see it, and cannot buy it yet."
                : "Customers will see it on your website and can buy what is in stock.",
              action: soon ? "Approve & show" : "Approve & Publish",
            }
          : {
              title: "Publish these changes?",
              text: `Customers will see: ${data.changes.map((c) => c.label.toLowerCase()).join(", ")}.`,
              action: "Publish changes",
            },
      ))
    )
      return;
    setBusy("publish");
    const r = await send("POST", `/products/${draft.id}/${mode ? "approve-and-publish" : "publish-changes"}`, {
      mode,
      note: "",
    });
    await draft.reload();
    setBusy("");
    setNote({
      ok: r.ok,
      text: r.ok
        ? soon
          ? "Customers can see it as Coming Soon."
          : "Published. Customers see this version now."
        : r.message,
    });
  }
  async function discard() {
    if (
      !(await ask({
        title: "Go back to the published version?",
        text: "The changes you made since then are lost.",
        action: "Discard changes",
        keep: "Keep my changes",
        danger: true,
      }))
    )
      return;
    const r = await send("POST", `/products/${draft.id}/discard-changes`);
    if (r.ok) window.location.reload();
    else setNote({ ok: false, text: r.message });
  }
  const words = { saved: "All changes saved", waiting: "Not saved yet", saving: "Saving", failed: "Not saved" }[
    draft.state
  ];
  return (
    <div className="stack wide">
      <header className="stack tight">
        <nav aria-label="Breadcrumb" className="crumbs">
          <Link href={from ? `/admin/products?${from}` : "/admin/products"}>Catalog</Link>
          <Link href={record}>{draft.get("name")}</Link>
        </nav>
        <div className="row between">
          <h1>{draft.get("name") || "New product"}</h1>
          <div className="row">
            <span className={draft.state === "failed" ? "error" : "soft"} role="status">
              {words}
            </span>
            <a className="btn plain" href={`/admin/products/${draft.id}/preview`} target="_blank" rel="noopener">
              Preview
            </a>
          </div>
        </div>
      </header>
      <Stepper steps={steps} at={at} go={(k) => open(k)} label="Steps of this product" />
      <section className="stack" aria-labelledby="step">
        <h2 id="step" tabIndex={-1} ref={title}>
          {here.label}
        </h2>
        {here.state === "blocked" ? (
          <div className="box stack tight">
            <p>{here.reason}</p>
            <div>
              <button type="button" className="btn" onClick={() => open(at === "options" ? "category" : "options")}>
                {at === "options" ? "Choose a category" : "Choose the options"}
              </button>
            </div>
          </div>
        ) : (
          <Body draft={draft} setup={setup} fields={fields} open={open} />
        )}
      </section>
      {draft.problem && (
        <p className="error" role="alert">
          {draft.problem}{" "}
          {draft.problem.includes("another tab") ? (
            <button type="button" className="link" onClick={() => window.location.reload()}>
              Reload
            </button>
          ) : (
            <button type="button" className="link" onClick={() => void save()}>
              Try again
            </button>
          )}
        </p>
      )}
      {note && (
        <p className={note.ok ? "good" : "error"} role={note.ok ? "status" : "alert"}>
          {note.text} {note.ok && listed && data.live && <SiteLink slug={data.live.slug} />}
        </p>
      )}
      <footer className="stepbar">
        <div className="row">
          <button type="button" className="btn plain" disabled={n === 0} onClick={() => open(ORDER[n - 1]!)}>
            Previous
          </button>
          {at !== "review" && (
            <button type="button" className={`btn ${reviewed ? "plain" : ""}`} onClick={() => open(ORDER[n + 1]!)}>
              Next
            </button>
          )}
          {reviewed && at !== "review" && (
            <button type="button" className="btn" onClick={() => open("review")}>
              Save & Return to Review
            </button>
          )}
          {at === "review" &&
            setup.sells &&
            (listed ? (
              <button
                type="button"
                className="btn"
                disabled={!data.changed || Boolean(busy)}
                title={data.changed ? undefined : "Customers already see this version."}
                onClick={() => void publish()}
              >
                {busy ? "Publishing" : "Publish Changes"}
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={Boolean(busy) || data.review.blockers > 0}
                aria-describedby={data.review.blockers ? "why" : undefined}
                onClick={() => void publish(draft.get("site_mode") as "sell")}
              >
                {busy ? "Publishing" : "Approve & Publish"}
              </button>
            ))}
          {at === "review" && listed && data.changed && (
            <button type="button" className="btn plain" onClick={() => void discard()}>
              Discard changes
            </button>
          )}
        </div>
        {at === "review" && data.review.blockers > 0 && (
          <p id="why" className="soft">
            {data.review.blockers === 1 ? "1 thing is" : `${data.review.blockers} things are`} missing above.
          </p>
        )}
        <div className="row">
          <button type="button" className="btn plain" onClick={() => void save()}>
            Save draft
          </button>
          <button type="button" className="btn plain" onClick={() => void exit()}>
            Save & Exit
          </button>
        </div>
      </footer>
      {dialog}
    </div>
  );
}
export const SiteLink = ({ slug }: { slug: string }) => (
  <a href={`/products/${slug}`} target="_blank" rel="noopener">
    View on website
  </a>
);
