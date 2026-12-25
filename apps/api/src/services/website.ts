import type { Actor } from "@alankara/shared/types/actor";
import * as base from "@/repositories/base";
import * as catalog from "@/repositories/catalog";
import { read, readPublic, write, type Tx } from "@/repositories/db";
import * as site from "@/repositories/site";
import { AppError, conflict, notFound } from "@/utilities/errors";
import { PARTS } from "@/validators/website";
import { photoLinks } from "./admin";
import { audit, business, requireRole, requireStaff } from "./common";
import { showPictures, siteDocuments } from "./pictures";
import { load, sectionsOf, shopOf } from "./site";

/** The Website Manager. Every part has a draft; customers see its last published version. */
type Part = base.Row<"site_content">;
type Problem = { path: string; message: string };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A page without text is not on the website, so there is nothing to publish until it has some. */
const blank = (p: Part) => p.kind === "page" && !(p.draft as { body?: string }).body;
const pictures = (data: unknown) =>
  ((data as { sections?: { image?: string }[] })?.sections ?? []).flatMap((s) => s.image || []);

export async function parts(actor: Actor) {
  requireStaff(actor);
  return read({ ...actor, system: true }, async (tx) => {
    const owner = (await business(tx)).id,
      rows = await base.list(tx, "site_content", {}, "sort"),
      live = await site.published(tx),
      docs = await base.list(tx, "documents", { owner_type: "site", uploaded: true }),
      links = await photoLinks(docs.map((d) => d.path));
    return {
      owner_id: owner,
      pictures: docs.flatMap((d) =>
        links[d.path] ? [{ path: `site/${d.id}`, url: links[d.path]!, name: d.filename }] : [],
      ),
      parts: rows.map((r) => {
        const now = live.find((l) => l.entity_id === r.key);
        return {
          key: r.key,
          kind: r.kind as keyof typeof PARTS,
          title: r.title,
          draft: r.draft as Record<string, never>,
          state: (now ? (same(now.data, r.draft) ? "published" : "edited") : blank(r) ? "empty" : "not_published") as
            "published" | "edited" | "empty" | "not_published",
          version: now?.version ?? null,
          published_at: now?.published_at ?? null,
          updated_at: r.updated_at,
        };
      }),
    };
  });
}
function shape(kind: string, data: unknown) {
  const r = PARTS[kind as keyof typeof PARTS].safeParse(data);
  if (r.success) return r.data;
  const details = r.error.issues.map((i) => ({
    path: i.path.join("."),
    message: /^(Invalid|Too|Expected)/.test(i.message) ? "Check this value." : i.message,
  }));
  throw new AppError(422, "invalid", details[0]!.message, details);
}
export function save(actor: Actor, key: string, data: unknown) {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    const p = await site.lockPart(tx, key);
    await site.saveDraft(tx, key, shape(p.kind, data) as object);
    return { id: key, ok: true };
  });
}
/** Links that would lead a customer nowhere, and collections that do not exist. */
async function deadLinks(tx: Tx, p: Part): Promise<Problem[]> {
  const known = await site.addresses(tx),
    fixed = ["/", "/shop", "/collections", "/search", "/wishlist", "/cart", "/track"],
    lost = (link: string) => {
      if (!link.startsWith("/")) return false;
      const path = link.split(/[?#]/)[0]!;
      return !fixed.includes(path) && !known.has(path);
    },
    d = p.draft as {
      link?: string;
      links?: { link: string }[];
      sections?: { kind: string; title: string; hidden: boolean; link: string; button: string; collection: string }[];
    },
    out: Problem[] = [],
    check = (link: string | undefined, path: string) =>
      link && lost(link) && out.push({ path, message: `Nothing is at ${link}. Choose another address.` });
  check(d.link, "link");
  d.links?.forEach((l, i) => check(l.link, `links.${i}.link`));
  d.sections?.forEach((s, i) => {
    if (s.hidden) return;
    check(s.link, `sections.${i}.link`);
    if (s.button && !s.link)
      out.push({ path: `sections.${i}.link`, message: `Choose where the button in “${s.title}” goes.` });
    if (s.kind === "collection" && !known.has(`/collections/${s.collection}`))
      out.push({ path: `sections.${i}.collection`, message: `Choose a collection for “${s.title}”.` });
  });
  return out;
}
/** Makes the drafts of these parts what customers see. All of them, or none. */
export async function publish(actor: Actor, keys: string[], note: string) {
  requireRole(actor, "sales");
  const wanted = await read({ ...actor, system: true }, async (tx) => {
    const rows = (await base.list(tx, "site_content", {}, "sort")).filter((r) => keys.includes(r.key));
    return siteDocuments(
      tx,
      rows.flatMap((r) => pictures(r.draft)),
    );
  });
  await showPictures(wanted);
  return write(actor, async (tx) => {
    const live = await site.published(tx);
    let count = 0;
    for (const key of [...new Set(keys)].sort()) {
      const p = await site.lockPart(tx, key),
        now = live.find((l) => l.entity_id === key);
      if (now ? same(now.data, p.draft) : blank(p)) continue;
      // Stored in its full shape, so that opening and saving it again is not a change.
      p.draft = await site.saveDraft(tx, key, shape(p.kind, p.draft));
      const problems = await deadLinks(tx, p);
      if (problems.length)
        throw new AppError(
          422,
          "not_ready",
          `${p.title}: ${problems[0]!.message}`,
          problems.map((x) => ({ ...x, part: key })),
        );
      if (pictures(p.draft).some((x) => !wanted.some((d) => x === `site/${d.id}`)))
        throw conflict("A picture was changed a moment ago. Publish again.");
      const version = await catalog.publish(tx, "site", key, p.draft as object, actor.userId, note);
      await audit(tx, actor, "website.published", "site", key, { version, note });
      count++;
    }
    return { ok: true, repeated: !count, number: String(count) };
  });
}
export const versions = (actor: Actor, key: string) => {
  requireStaff(actor);
  return read({ ...actor, system: true }, (tx) => catalog.versions(tx, "site", key));
};
/** Puts an earlier version, or the live one, back into the draft. Customers see it after Publish changes. */
export function restore(actor: Actor, key: string, version: number | "live") {
  requireRole(actor, "sales");
  return write(actor, async (tx) => {
    await site.lockPart(tx, key);
    const row =
      version === "live"
        ? await catalog.live(tx, "site", key)
        : await base.find(tx, "publications", { entity_type: "site", entity_id: key, version });
    if (!row) throw notFound("That version");
    await site.saveDraft(tx, key, row.data as object);
    await audit(tx, actor, version === "live" ? "website.changes_discarded" : "website.version_restored", "site", key, {
      version: row.version,
    });
    return { ok: true, number: String(row.version) };
  });
}
/** The website with every draft in place, for staff only. */
export async function preview(actor: Actor) {
  requireStaff(actor);
  const { content, pic } = await read({ ...actor, system: true }, async (tx) => {
    const rows = await base.list(tx, "site_content", {}, "sort"),
      docs = await base.list(tx, "documents", { owner_type: "site", uploaded: true }),
      links = await photoLinks(docs.map((d) => d.path));
    return {
      content: new Map(
        rows.map((r) => [r.key, { key: r.key, data: r.draft as Record<string, never>, published_at: r.updated_at }]),
      ),
      pic: (path: string) => {
        const doc = docs.find((d) => path === `site/${d.id}`);
        return (doc && links[doc.path]) ?? "";
      },
    };
  });
  const c = await readPublic(load),
    home = content.get("home")?.data as { sections?: unknown[] } | undefined;
  return {
    shop: shopOf(c, content, false),
    sections: sectionsOf(c, home?.sections ?? [], pic),
    pages: [...content.values()].flatMap((r) => {
      const d = r.data as { title?: string; body?: string };
      return d.body === undefined ? [] : [{ key: r.key, title: d.title ?? "", body: d.body }];
    }),
  };
}
