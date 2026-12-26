"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import type { HomeSection } from "@alankara/shared/dto/site";
import { send, type Sent } from "@/client/send";
import { useConfirm } from "@/components/ConfirmDialog";
import { Moment, Pick, Text, Tick } from "@/components/inputs";
import Picture, { type Pictures } from "@/components/Picture";

type Part = Answer<"/website">["parts"][number];
type Target = { value: string; label: string };
type Go = { label: string; link: string };
type Data = {
  sections?: HomeSection[];
  text?: string;
  link?: string;
  from?: string | null;
  to?: string | null;
  hidden?: boolean | string[];
  links?: Go[];
  social?: Go[];
  order?: string[];
  title?: string;
  body?: string;
};
const KINDS: Record<HomeSection["kind"], string> = {
  banner: "Banner",
  categories: "Main categories",
  collection: "A collection",
  featured: "Featured products",
  text: "Text",
};
const STATES = {
  published: "Published",
  edited: "Changes not published",
  not_published: "Not published yet",
  empty: "Empty, not shown",
};
const swap = <T,>(list: T[], i: number, by: number) => {
  const next = [...list];
  next.splice(i + by, 0, next.splice(i, 1)[0]!);
  return next;
};
/** The buttons that every entry of a list has. */
function Moves({
  name,
  i,
  count,
  move,
  remove,
  children,
}: {
  name: string;
  i: number;
  count: number;
  move: (by: number) => void;
  remove?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="row">
      {children}
      <button type="button" className="link" disabled={!i} onClick={() => move(-1)}>
        Move up<span className="unseen"> {name}</span>
      </button>
      <button type="button" className="link" disabled={i === count - 1} onClick={() => move(1)}>
        Move down<span className="unseen"> {name}</span>
      </button>
      {remove && (
        <button type="button" className="link error" onClick={remove}>
          Remove<span className="unseen"> {name}</span>
        </button>
      )}
    </div>
  );
}
/** Where a link goes: a place on this website, or any other address. */
function Goes({
  label,
  name,
  value,
  change,
  targets,
  error,
  optional,
}: {
  label: string;
  name: string;
  value: string;
  change: (v: string) => void;
  targets: Target[];
  error?: string;
  optional?: boolean;
}) {
  const [other, setOther] = useState(value !== "" && !targets.some((t) => t.value === value));
  return (
    <>
      <Pick
        label={label}
        name={other ? `${name}.pick` : name}
        value={other ? "other" : value}
        empty={optional ? "Nowhere" : "Choose"}
        options={[...targets, { value: "other", label: "Another address" }]}
        error={other ? undefined : error}
        change={(v) => {
          setOther(v === "other");
          change(v === "other" ? "" : v);
        }}
      />
      {other && <Text label="Address" name={name} value={value} change={change} error={error} placeholder="https://" />}
    </>
  );
}
function Links({
  label,
  name,
  value,
  change,
  targets,
  errors,
  add,
}: {
  label: string;
  name: string;
  value: Go[];
  change: (v: Go[]) => void;
  targets: Target[];
  errors: Record<string, string>;
  add: string;
}) {
  const set = (i: number, v: Partial<Go>) => change(value.map((x, n) => (n === i ? { ...x, ...v } : x)));
  return (
    <fieldset className="group">
      <legend>{label}</legend>
      {!value.length && <p className="soft">None yet.</p>}
      <ol className="arrange">
        {value.map((l, i) => (
          <li key={i}>
            <div className="fields">
              <Text
                label="Text"
                name={`${name}.${i}.label`}
                value={l.label}
                change={(v) => set(i, { label: v })}
                error={errors[`${name}.${i}.label`]}
                max={60}
              />
              {targets.length ? (
                <Goes
                  label="Goes to"
                  name={`${name}.${i}.link`}
                  value={l.link}
                  change={(v) => set(i, { link: v })}
                  targets={targets}
                  error={errors[`${name}.${i}.link`]}
                />
              ) : (
                <Text
                  label="Address"
                  name={`${name}.${i}.link`}
                  value={l.link}
                  change={(v) => set(i, { link: v })}
                  error={errors[`${name}.${i}.link`]}
                  placeholder="https://"
                />
              )}
            </div>
            <Moves
              name={l.label || `link ${i + 1}`}
              i={i}
              count={value.length}
              move={(by) => change(swap(value, i, by))}
              remove={() => change(value.filter((_, n) => n !== i))}
            />
          </li>
        ))}
      </ol>
      <div>
        <button type="button" className="btn plain" onClick={() => change([...value, { label: "", link: "" }])}>
          {add}
        </button>
      </div>
    </fieldset>
  );
}

export default function Editor({
  part,
  owner,
  pictures,
  targets,
  collections,
  fields,
}: {
  part: Part;
  owner: string;
  pictures: Pictures;
  targets: Target[];
  collections: Target[];
  fields: { key: string; label: string }[];
}) {
  const router = useRouter(),
    [ask, dialog] = useConfirm(),
    [d, setD] = useState(part.draft as Data),
    [known, setKnown] = useState(part.updated_at),
    [loading, start] = useTransition(),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null),
    [open, setOpen] = useState<string | null>(null);
  // After publishing, discarding or restoring, the page brings the new draft. What was said stays.
  if (known !== part.updated_at) {
    setKnown(part.updated_at);
    setD(part.draft as Data);
    setDirty(false);
  }
  const refresh = () => start(() => router.refresh());
  const set = (v: Data) => {
    setD((x) => ({ ...x, ...v }));
    setDirty(true);
    setMessage(null);
  };
  // The browser asks before a tab with unsaved changes is closed.
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);
  function show(r: Sent<unknown>, text: string) {
    setErrors(Object.fromEntries(r.problems.map((p) => [p.path, p.message])));
    setMessage({ ok: r.ok, text: r.ok ? text : r.message });
    const first = r.problems[0]?.path;
    if (first) {
      const m = /^sections\.(\d+)/.exec(first);
      if (m) setOpen(d.sections![Number(m[1])]!.id);
      setTimeout(() => document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus());
    }
    return r.ok;
  }
  async function save(quiet = false) {
    if (!dirty) return true;
    const r = await send("PUT", `/website/${part.key}`, { data: d });
    if (r.ok) setDirty(false);
    return quiet && r.ok ? true : show(r, "Draft saved. Customers still see the published version.");
  }
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    await f();
    setBusy(false);
  };
  const publish = () =>
    run(async () => {
      if (!(await save(true))) return;
      if (
        !(await ask({
          title: `Publish ${part.title}?`,
          text: "Customers see it at once.",
          action: "Publish changes",
          keep: "Not yet",
        }))
      )
        return;
      const r = await send<{ repeated?: boolean }>("POST", "/website/publish", { keys: [part.key], note: "" });
      if (show(r, r.data?.repeated ? "Nothing changed since the last version." : "Published. Customers see it now."))
        refresh();
    });
  const discard = () =>
    run(async () => {
      if (
        !(await ask({
          title: "Discard your changes?",
          text: "The draft goes back to what customers see now.",
          action: "Discard changes",
          keep: "Keep my changes",
          danger: true,
        }))
      )
        return;
      const r = await send("POST", `/website/${part.key}/discard-changes`);
      if (show(r, "Changes discarded.")) {
        setDirty(false);
        refresh();
      }
    });
  const leave = async (e: React.MouseEvent, href: string) => {
    if (!dirty) return;
    e.preventDefault();
    if (await save(true)) router.push(href);
  };
  const sections = d.sections ?? [],
    section = (i: number, v: Partial<HomeSection>) =>
      set({ sections: sections.map((s, n) => (n === i ? { ...s, ...v } : s)) }),
    hidden = (d.hidden as string[] | undefined) ?? [],
    place = (k: string) => (d.order?.includes(k) ? d.order.indexOf(k) : 1000),
    ordered = part.kind === "filters" ? [...fields].sort((a, b) => place(a.key) - place(b.key)) : [];
  return (
    <form
      className="stack"
      inert={loading}
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => save());
      }}
    >
      {dialog}
      <nav aria-label="Breadcrumb" className="crumbs">
        <Link href="/admin/website" onClick={(e) => void leave(e, "/admin/website")}>
          Website
        </Link>
      </nav>
      <div className="row between">
        <h1>{part.title}</h1>
        <span className={`pill ${part.state === "published" && !dirty ? "done" : "wait"}`}>
          {dirty ? "Not saved yet" : STATES[part.state]}
        </span>
      </div>
      {part.kind === "home" && (
        <>
          <ol className="arrange">
            {sections.map((s, i) => (
              <li key={s.id} className={s.hidden ? "faded" : ""}>
                <div>
                  <b>{s.title || "No heading yet"}</b> <span className="soft">{KINDS[s.kind]}</span>
                </div>
                <Moves
                  name={s.title}
                  i={i}
                  count={sections.length}
                  move={(by) => set({ sections: swap(sections, i, by) })}
                  remove={async () => {
                    if (
                      await ask({
                        title: `Remove “${s.title || KINDS[s.kind]}”?`,
                        text: "Hide it instead if you want it back later.",
                        action: "Remove",
                        keep: "Keep it",
                        danger: true,
                      })
                    )
                      set({ sections: sections.filter((x) => x.id !== s.id) });
                  }}
                >
                  <button
                    type="button"
                    className="link"
                    aria-expanded={open === s.id}
                    onClick={() => setOpen(open === s.id ? null : s.id)}
                  >
                    {open === s.id ? "Close" : "Edit"}
                    <span className="unseen"> {s.title}</span>
                  </button>
                  <button type="button" className="link" onClick={() => section(i, { hidden: !s.hidden })}>
                    {s.hidden ? "Show" : "Hide"}
                    <span className="unseen"> {s.title}</span>
                  </button>
                </Moves>
                {open === s.id && (
                  <div className="stack full">
                    <div className="fields">
                      <Text
                        label="Heading"
                        name={`sections.${i}.title`}
                        value={s.title}
                        change={(v) => section(i, { title: v })}
                        error={errors[`sections.${i}.title`]}
                        max={120}
                        required
                      />
                      {s.kind === "collection" && (
                        <Pick
                          label="Collection"
                          name={`sections.${i}.collection`}
                          value={s.collection}
                          empty="Choose"
                          options={collections}
                          change={(v) => section(i, { collection: v })}
                          error={errors[`sections.${i}.collection`]}
                        />
                      )}
                      {(s.kind === "banner" || s.kind === "text") && (
                        <>
                          <Text
                            label="Text"
                            name={`sections.${i}.text`}
                            long
                            value={s.text ?? ""}
                            change={(v) => section(i, { text: v })}
                            max={600}
                          />
                          <Text
                            label="Button"
                            name={`sections.${i}.button`}
                            value={s.button ?? ""}
                            change={(v) => section(i, { button: v })}
                            max={40}
                            help="Empty: no button."
                          />
                          <Goes
                            label="The button goes to"
                            name={`sections.${i}.link`}
                            value={s.link ?? ""}
                            change={(v) => section(i, { link: v })}
                            targets={targets}
                            error={errors[`sections.${i}.link`]}
                            optional
                          />
                        </>
                      )}
                    </div>
                    {(s.kind === "banner" || s.kind === "text") && (
                      <Picture
                        value={s.image ?? ""}
                        change={(v) => section(i, { image: v })}
                        pictures={pictures}
                        owner={owner}
                        error={errors[`sections.${i}.image`]}
                      />
                    )}
                    {s.kind === "featured" && (
                      <p className="soft">
                        Shows products marked as featured in their Website step.{" "}
                        <Link href="/admin/products?website=published">Open products</Link>
                      </p>
                    )}
                    {s.kind === "categories" && (
                      <p className="soft">
                        Shows main categories that have products, in the order of{" "}
                        <Link href="/admin/categories">Categories</Link>.
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
          <div className="fields">
            <Pick
              label="Add a section"
              name="add"
              value=""
              empty="Choose"
              options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))}
              change={(v) => {
                if (!v) return;
                const id = `s${Date.now().toString(36)}`;
                set({
                  sections: [
                    ...sections,
                    {
                      id,
                      kind: v as HomeSection["kind"],
                      title: "",
                      text: "",
                      button: "",
                      link: "",
                      image: "",
                      collection: "",
                      hidden: false,
                    },
                  ],
                });
                setOpen(id);
              }}
            />
          </div>
        </>
      )}
      {part.kind === "announcement" && (
        <div className="fields">
          <Text
            label="Text"
            name="text"
            full
            value={d.text ?? ""}
            change={(v) => set({ text: v })}
            error={errors.text}
            max={200}
            help="Empty: no line at the top."
          />
          <Goes
            label="Goes to"
            name="link"
            value={d.link ?? ""}
            change={(v) => set({ link: v })}
            targets={targets}
            error={errors.link}
            optional
          />
          <Moment
            label="Show from"
            name="from"
            value={d.from ?? null}
            change={(v) => set({ from: v })}
            help="Empty: at once."
          />
          <Moment
            label="Show until"
            name="to"
            value={d.to ?? null}
            change={(v) => set({ to: v })}
            error={errors.to}
            help="Empty: until you hide it."
          />
          <Tick label="Show it" name="hidden" value={!d.hidden} change={(v) => set({ hidden: !v })} />
        </div>
      )}
      {part.kind === "navigation" && (
        <Links
          label="Links in the menu"
          name="links"
          value={d.links ?? []}
          change={(v) => set({ links: v })}
          targets={targets}
          errors={errors}
          add="Add a link"
        />
      )}
      {part.kind === "footer" && (
        <>
          <Text
            label="Text under your name"
            name="text"
            long
            value={d.text ?? ""}
            change={(v) => set({ text: v })}
            max={600}
          />
          <Links
            label="Links"
            name="links"
            value={d.links ?? []}
            change={(v) => set({ links: v })}
            targets={targets}
            errors={errors}
            add="Add a link"
          />
          <Links
            label="Social pages"
            name="social"
            value={d.social ?? []}
            change={(v) => set({ social: v })}
            targets={[]}
            errors={errors}
            add="Add a social page"
          />
        </>
      )}
      {part.kind === "filters" && (
        <>
          <p className="soft">
            Price and availability are always there. Which fields can be filters is set under{" "}
            <Link href="/admin/settings/fields">Configurations</Link>.
          </p>
          <ol className="arrange">
            {ordered.map((f, i) => (
              <li key={f.key} className={hidden.includes(f.key) ? "faded" : ""}>
                <b>{f.label}</b>
                <Moves
                  name={f.label}
                  i={i}
                  count={ordered.length}
                  move={(by) => set({ order: swap(ordered, i, by).map((x) => x.key) })}
                >
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      set({ hidden: hidden.includes(f.key) ? hidden.filter((x) => x !== f.key) : [...hidden, f.key] })
                    }
                  >
                    {hidden.includes(f.key) ? "Show" : "Hide"}
                    <span className="unseen"> {f.label}</span>
                  </button>
                </Moves>
              </li>
            ))}
          </ol>
        </>
      )}
      {part.kind === "page" && (
        <div className="fields">
          <Text
            label="Heading"
            name="title"
            value={d.title ?? ""}
            change={(v) => set({ title: v })}
            error={errors.title}
            max={120}
            required
          />
          <div className="full page-text">
            <Text
              label="Text"
              name="body"
              long
              value={d.body ?? ""}
              change={(v) => set({ body: v })}
              error={errors.body}
              help="An empty line starts a paragraph. Start a line with ## for a heading, or with - for a list. While this is empty, the page is not on the website."
            />
          </div>
        </div>
      )}
      {message && (
        <p className={message.ok ? "good" : "error"} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
      <div className="stepbar">
        <div className="row">
          <button className="btn plain" disabled={busy || !dirty}>
            Save draft
          </button>
          <Link
            className="btn plain"
            href={`/admin/website/preview?show=${part.kind === "page" ? part.key : "home"}`}
            onClick={(e) =>
              void leave(e, `/admin/website/preview?show=${part.kind === "page" ? part.key : "home"}&from=${part.key}`)
            }
          >
            Preview
          </Link>
          {part.state === "edited" && (
            <button type="button" className="link" disabled={busy} onClick={discard}>
              Discard changes
            </button>
          )}
        </div>
        <button
          type="button"
          className="btn"
          disabled={busy || (!dirty && (part.state === "published" || part.state === "empty"))}
          onClick={publish}
        >
          Publish changes
        </button>
      </div>
    </form>
  );
}
