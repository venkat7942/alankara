import type { FieldRow } from "@/repositories/catalog";
import * as base from "@/repositories/base";
import * as catalog from "@/repositories/catalog";
import { read, write, type Tx } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { checkDetails, slugOf, type Values } from "@alankara/shared/utilities/fields";
import { BUILT_IN, type Entity, type LayoutItem, type LayoutKind } from "@alankara/shared/utilities/layouts";
import { AppError, conflict, invalid, notFound } from "@/utilities/errors";
import { showPictures, siteDocuments } from "./pictures";
import type { CategoryInput, ChoiceInput, CollectionInput, FieldInput } from "@/validators/catalog";
import { audit, requireRole, requireStaff } from "./common";

/** Categories from the chosen one up to its main category. */
export function lineage<T extends { id: string; parent_id: string | null }>(tree: T[], id: string | null): T[] {
  const up: T[] = [];
  for (let at = tree.find((c) => c.id === id); at && !up.includes(at); at = tree.find((c) => c.id === at!.parent_id))
    up.push(at);
  return up;
}
/** The fields a record is asked for. A product gets those of its category and of every category above it. */
export function fieldsOf(
  rows: FieldRow[],
  tree: { id: string; parent_id: string | null }[],
  categoryId: string | null,
) {
  const line = lineage(tree, categoryId).map((c) => c.id);
  return rows
    .filter((f) => f.entity !== "product" || f.all_categories || f.categories.some((c) => line.includes(c.category_id)))
    .map((f) => ({
      ...f,
      required: f.required || f.categories.some((c) => c.required && line.includes(c.category_id)),
    }));
}
/** Checks the configured answers of any record before it is saved. */
export async function details(tx: Tx, entity: Entity, given: Record<string, unknown>, stored: Values, complete = true) {
  const r = checkDetails(await catalog.fields(tx, entity), given, stored, complete);
  if (r.problems.length)
    throw invalid(
      r.problems[0]!.message,
      r.problems.map((p) => ({ path: `details.${p.key}`, message: p.message })),
    );
  return r.values;
}

export const configuration = (actor: Actor, entity: Entity) => {
  requireStaff(actor);
  return read(actor, async (tx) => ({
    fields: await catalog.fields(tx, entity),
    layouts: await base.list(tx, "layouts", { entity }),
    lists: await base.list(tx, "choice_lists", { active: true }, "sort"),
  }));
};
export const statusWords = (actor: Actor) => {
  requireStaff(actor);
  return read({ ...actor, system: true }, async (tx) => ({
    labels: await base.list(tx, "status_labels", {}),
    known: await catalog.statuses(tx),
  }));
};

export function saveField(actor: Actor, id: string | null, input: FieldInput) {
  requireRole(actor);
  return write(actor, async (tx) => {
    const before = id ? await base.lock(tx, "fields", id, "Field") : null;
    const { categories, key: wanted, ...values } = input,
      entity = before?.entity ?? input.entity;
    if (values.makes_variants && (entity !== "product" || values.kind !== "choice"))
      throw invalid("Only a product field with one choice from a list can make variants.");
    if (before && before.kind !== values.kind && (await catalog.fieldUse(tx, entity, before.key)))
      throw conflict("Records already hold answers of this kind. Add a new field and switch this one off.");
    const condition = values.show_if.field;
    if (condition) {
      const other = await base.find(tx, "fields", { entity, key: condition });
      if (!other || other.id === id) throw invalid("Choose another field for the condition.");
    }
    const row = before
      ? await base.update(tx, "fields", before.id, { ...values, entity })
      : await base.insert(tx, "fields", {
          ...values,
          entity,
          key: await freeKey(tx, entity, wanted || slugOf(values.label).replaceAll("-", "_")),
          sort: 1000,
        });
    if (categories) await catalog.setFieldCategories(tx, row.id, categories);
    await audit(tx, actor, before ? "field.changed" : "field.added", "field", row.id, {
      entity,
      key: row.key,
      before,
      after: values,
    });
    return row;
  });
}
async function freeKey(tx: Tx, entity: string, wanted: string) {
  const start = /^[a-z]/.test(wanted) ? wanted.slice(0, 36) : `field_${wanted}`.slice(0, 36);
  for (let n = 1; ; n++) {
    const key = n === 1 && start.length > 1 ? start : `${start}_${n}`;
    if (!(await base.find(tx, "fields", { entity, key }))) return key;
  }
}
export function saveChoice(actor: Actor, fieldId: string, choiceId: string | null, input: ChoiceInput) {
  requireRole(actor);
  return write(actor, async (tx) => {
    const field = await base.lock(tx, "fields", fieldId, "Field");
    if (!["choice", "multi_choice"].includes(field.kind)) throw invalid("This field has no list of choices.");
    if (choiceId && (await base.lock(tx, "field_choices", choiceId, "Choice")).field_id !== fieldId)
      throw notFound("Choice");
    const row = choiceId
      ? await base.update(tx, "field_choices", choiceId, input)
      : await base.insert(tx, "field_choices", {
          ...input,
          field_id: fieldId,
          value: slugOf(input.label).replaceAll("-", "_") || `choice_${Date.now()}`,
          sort: 1000,
        });
    await audit(tx, actor, choiceId ? "choice.changed" : "choice.added", "field", fieldId, {
      value: row.value,
      ...input,
    });
    return row;
  });
}
export function putInOrder(
  actor: Actor,
  table: "fields" | "field_choices" | "categories" | "collections",
  ids: string[],
) {
  requireRole(actor);
  return write(actor, async (tx) => {
    await catalog.reorder(tx, table, ids);
    await audit(tx, actor, "order.changed", table, ids[0] ?? "", { ids });
    return { ok: true };
  });
}
export function saveLayout(actor: Actor, input: { entity: Entity; kind: LayoutKind; items: LayoutItem[] }) {
  requireRole(actor);
  const held = BUILT_IN[input.entity][input.kind].filter(
    (p) => p.locked && input.items.some((i) => i.key === p.key && i.hidden),
  );
  if (held.length)
    throw new AppError(
      409,
      "protected",
      `${held.map((p) => p.label).join(", ")} cannot be hidden, because stock, money or publishing depends on it.`,
    );
  return write(actor, async (tx) => {
    await catalog.saveLayout(tx, input.entity, input.kind, { items: input.items });
    await audit(tx, actor, "layout.changed", "layout", `${input.entity}:${input.kind}`, { items: input.items });
    return { ok: true };
  });
}
export function saveStatusLabel(actor: Actor, v: { entity: string; status: string; label: string; tone: string }) {
  requireRole(actor);
  return write(actor, async (tx) => {
    if (
      !(await catalog.statuses(tx)).some((s) => s.entity === v.entity && s.status === v.status) &&
      v.entity !== "product"
    )
      throw notFound("Status");
    if (v.label) await catalog.saveStatusLabel(tx, v);
    else await catalog.dropStatusLabel(tx, v.entity, v.status);
    await audit(tx, actor, "status_label.changed", "status", `${v.entity}:${v.status}`, v);
    return { ok: true };
  });
}

export const categories = (actor: Actor) => {
  requireStaff(actor);
  return read(actor, catalog.categories);
};
/** Categories and collections have no draft, so their picture is public as soon as it is saved. */
async function showNow(actor: Actor, path?: string) {
  if (path) await showPictures(await read({ ...actor, system: true }, (tx) => siteDocuments(tx, [path])));
}
export async function saveCategory(actor: Actor, id: string | null, input: CategoryInput) {
  requireRole(actor, "sales");
  await showNow(actor, input.image_path);
  return write(actor, async (tx) => {
    const before = id ? await base.lock(tx, "categories", id, "Category") : null,
      tree = await base.list(tx, "categories");
    if (input.parent_id) {
      const up = lineage(tree, input.parent_id);
      if (!up.length) throw notFound("The main category");
      if (id && up.some((c) => c.id === id)) throw invalid("A category cannot stand under itself.");
      if (up.length > 2) throw invalid("Use at most three levels.");
    }
    const slug = await catalog.freeSlug(
      tx,
      "categories",
      input.slug || slugOf(input.name) || "category",
      id ?? undefined,
    );
    if (input.slug && slug !== input.slug) throw conflict("Another category already uses this web address.");
    const row = before
      ? await base.update(tx, "categories", before.id, { ...input, slug })
      : await base.insert(tx, "categories", { ...input, slug, sort: 1000 });
    if (before && before.slug !== slug) await catalog.redirect(tx, `/shop/${before.slug}`, `/shop/${slug}`);
    await audit(tx, actor, before ? "category.changed" : "category.added", "category", row.id, {
      before,
      after: input,
    });
    return row;
  });
}
export const collections = (actor: Actor) => {
  requireStaff(actor);
  return read(actor, catalog.collections);
};
export const collection = (actor: Actor, id: string) => {
  requireStaff(actor);
  return read(actor, async (tx) => {
    const row = await base.find(tx, "collections", { id });
    if (!row) throw notFound("Collection");
    return {
      ...row,
      product_ids: (await base.list(tx, "collection_products", { collection_id: id }, "sort")).map((r) => r.product_id),
    };
  });
};
export async function saveCollection(actor: Actor, id: string | null, { product_ids, ...input }: CollectionInput) {
  requireRole(actor, "sales");
  await showNow(actor, input.image_path);
  return write(actor, async (tx) => {
    const before = id ? await base.lock(tx, "collections", id, "Collection") : null;
    const slug = await catalog.freeSlug(
      tx,
      "collections",
      input.slug || slugOf(input.name) || "collection",
      id ?? undefined,
    );
    if (input.slug && slug !== input.slug) throw conflict("Another collection already uses this web address.");
    const row = before
      ? await base.update(tx, "collections", before.id, { ...input, slug })
      : await base.insert(tx, "collections", { ...input, slug, sort: 1000 });
    if (product_ids) await catalog.setCollectionProducts(tx, row.id, product_ids);
    if (before && before.slug !== slug)
      await catalog.redirect(tx, `/collections/${before.slug}`, `/collections/${slug}`);
    await audit(tx, actor, before ? "collection.changed" : "collection.added", "collection", row.id, {
      before,
      after: input,
    });
    return row;
  });
}
