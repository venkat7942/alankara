import { z } from "zod";
import { KINDS, showValue, type Value } from "@alankara/shared/utilities/fields";
import { addDays, dayStart, today } from "@alankara/shared/utilities/dates";
import * as base from "@/repositories/base";
import { write } from "@/repositories/db";
import { saveBusiness } from "@/services/admin";
import * as bills from "@/services/bills";
import { audit } from "@/services/common";
import * as config from "@/services/config";
import * as costing from "@/services/costing";
import * as inventory from "@/services/inventory";
import * as orders from "@/services/orders";
import * as products from "@/services/products";
import * as publishing from "@/services/publishing";
import * as purchaseOrders from "@/services/purchase-orders";
import * as reads from "@/services/reads";
import * as receiving from "@/services/receiving";
import * as shipments from "@/services/shipments";
import * as suppliers from "@/services/suppliers";
import * as website from "@/services/website";
import { AppError, conflict, invalid } from "@/utilities/errors";
import { adjustment, orderStep, price as onePrice, refund, returnMove, shipping, transfer } from "@/validators/admin";
import { category, choice, collection, field, productDraft } from "@/validators/catalog";
import { minor, minorOrZero, uuid } from "@/validators/fields";
import { payment, poMove, receipt, shipmentEdit, shipmentMove } from "@/validators/purchasing";
import { supplier } from "@/validators/suppliers";
import { fileOf } from "./forms";
import {
  cash,
  cents,
  changing,
  choose,
  date,
  day,
  money,
  nullish,
  phrase,
  pickBill,
  pickBin,
  pickCategory,
  pickOrder,
  pickProduct,
  pickPurchaseOrder,
  pickReturn,
  pickShipment,
  pickSupplier,
  pickVariant,
  record,
  statusWord,
  usd,
  words,
  type Action,
  type Field,
  type Talk,
} from "./kit";

/** Everything that changes records. Each one shows exactly what it will do, and does it only when a person confirms. */
const several = z.array(record("Product")).min(1).max(100);
const names = async (t: Talk, list: string[]) => {
  const all = [];
  for (const p of list) all.push(await pickProduct(t, p));
  return [...new Map(all.map((p) => [p.id, p])).values()];
};
/** Does the same to many records, and says honestly which ones did not work. */
async function each<T>(rows: T[], name: (row: T) => string, act: (row: T) => Promise<unknown>, done: string) {
  const failed: string[] = [];
  for (const r of rows)
    try {
      await act(r);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      failed.push(`${name(r)}: ${e.message}`);
    }
  const ok = rows.length - failed.length;
  if (!ok) throw invalid(failed.join(" "));
  return `${ok} ${ok === 1 ? "product" : "products"} ${done}.${failed.length ? ` Not done: ${failed.join(" ")}` : ""}`;
}
const title = (r: { name: string; title: string }) =>
  r.title && r.title !== r.name && r.title !== "Default" ? `${r.name}, ${r.title}` : r.name;
const changed = (rows: [string, string, string][]) => ({ columns: ["What", "Now", "After"], rows });

const ABOUT_SUPPLIER = {
  name: phrase(),
  contact_name: phrase(),
  phone: phrase(40),
  email: phrase(),
  tax_registration: phrase(60),
  payment_terms: phrase(500),
  payment_terms_days: nullish(z.number().int().min(0).max(365)),
};
const catalog: Action[] = [
  changing({
    name: "create_product",
    module: "Products",
    title: "Add a product",
    about:
      "Add one product as a draft. Only the name is needed. Photos, stock and publishing come after. Never make up a description, price or category the person did not give; offer to write a description instead.",
    roles: ["sales", "procurement"],
    input: z.object({
      name: z.string().trim().min(1).max(200),
      category: nullish(record("Category")),
      price: nullish(money).describe("Selling price in US dollars."),
      short_description: phrase(300),
      description: phrase(5000),
    }),
    exact: z.object({
      name: z.string().trim().min(1, "Enter the product name.").max(200),
      category_id: uuid.nullable(),
      price_minor: minor.nullable(),
      short_description: z.string().trim().max(300),
      description: z.string().trim().max(5000),
    }),
    prepare: async (t, i) => ({
      exact: {
        name: i.name,
        category_id: i.category ? (await pickCategory(t, i.category)).id : null,
        price_minor: i.price === undefined ? null : cents(i.price),
        short_description: i.short_description ?? "",
        description: i.description ?? "",
      },
    }),
    look: async (t, e) => {
      const all = await config.categories(t.actor),
        { rows } = await reads.products(t.actor, { search: e.name, status: ["draft", "active", "archived"] });
      return {
        title: "Add product",
        action: "Add product",
        facts: [
          ["Name", e.name],
          ["Category", all.find((c) => c.id === e.category_id)?.name ?? "Not chosen"],
          ["Price", usd(e.price_minor) || "Not set"],
          ...(e.short_description ? [["Short description", e.short_description] as [string, string]] : []),
          ...(e.description ? [["Description", e.description] as [string, string]] : []),
        ],
        warnings: [
          ...(rows.some((p) => p.name.toLowerCase() === e.name.toLowerCase())
            ? [`There is already a product called ${e.name}.`]
            : []),
          "It is a draft. Customers see it after you publish it.",
        ],
        fields: [
          { name: "name", label: "Name", value: e.name, required: true },
          {
            name: "category_id",
            label: "Category",
            type: "select",
            value: e.category_id,
            empty: "Not chosen",
            options: all.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name })),
          },
          { name: "price_minor", label: "Price in dollars", type: "money", value: e.price_minor },
          { name: "short_description", label: "Short description", value: e.short_description, full: true },
          { name: "description", label: "Description", type: "textarea", value: e.description },
        ],
      };
    },
    act: async (t, e) => {
      const p = await products.create(t.actor, { name: e.name, category_id: e.category_id }),
        go = {
          href: `/admin/products/${p.id}/edit`,
          label: "Finish product",
          entity: ["product", p.id] as [string, string],
        };
      try {
        await products.addVariants(t.actor, p.id, [{}]);
        if (e.short_description || e.description)
          await products.save(t.actor, p.id, { short_description: e.short_description, description: e.description });
        if (e.price_minor) {
          const v = (await reads.product(t.actor, p.id)).variants[0]!;
          await products.saveVariants(t.actor, p.id, { variants: [{ id: v.id, price_minor: e.price_minor }] });
        }
      } catch (x) {
        if (!(x instanceof AppError)) throw x;
        return { ...go, text: `${e.name} is added, but not everything was saved. ${x.message}` };
      }
      return { ...go, text: `${e.name} is added as a draft. Add photos next.` };
    },
  }),
  changing({
    name: "update_product",
    module: "Products",
    title: "Change a product",
    about:
      "Change the name, texts, category, care text, badge or answers to product fields of one product. Look at the product first. For prices use set_prices.",
    roles: ["sales", "procurement"],
    input: z.object({
      product: record("Product"),
      name: phrase(),
      category: nullish(record("Category")),
      short_description: phrase(300),
      description: phrase(5000),
      care_instructions: phrase(2000),
      badge: phrase(30),
      featured: nullish(z.boolean()),
      answers: nullish(z.array(z.object({ field: z.string().max(80), value: z.string().max(200) })).max(20)).describe(
        "Answers to product fields, such as Fabric: Silk. Use the names of the fields and choices.",
      ),
    }),
    exact: z.object({ id: uuid, change: productDraft }),
    prepare: async (t, i) => {
      const p = await pickProduct(t, i.product),
        { product: _p, category: c, answers, ...plain } = i,
        change: z.input<typeof productDraft> = Object.fromEntries(
          Object.entries(plain).filter(([, v]) => v !== undefined),
        );
      if (c) change.category_id = (await pickCategory(t, c)).id;
      if (answers?.length) {
        const { fields } = await config.configuration(t.actor, "product");
        change.details = {};
        for (const a of answers) {
          const f = choose(fields, a.field, "Field", (x) => ({ id: x.id, label: x.label, names: [x.label, x.key] })),
            picked = (v: string) =>
              choose(
                f.choices.filter((x) => x.active),
                v.trim(),
                f.label,
                (x) => ({ id: x.value, label: x.label, names: [x.label, x.value] }),
              ).value;
          change.details[f.key] =
            f.kind === "choice"
              ? picked(a.value)
              : f.kind === "multi_choice"
                ? a.value.split(",").map(picked)
                : f.kind === "number"
                  ? Number(a.value)
                  : f.kind === "yes_no"
                    ? /^(yes|true)$/i.test(a.value)
                    : a.value;
        }
      }
      if (!Object.keys(change).length) throw invalid("Say what should change.");
      return { exact: { id: p.id, change } };
    },
    look: async (t, e) => {
      const { product: p } = await products.editor(t.actor, e.id),
        { fields } = await config.configuration(t.actor, "product"),
        all = await config.categories(t.actor),
        label: Record<string, string> = {
          name: "Name",
          short_description: "Short description",
          description: "Description",
          care_instructions: "Care",
          badge: "Badge",
        },
        rows: [string, string, string][] = [];
      for (const [k, l] of Object.entries(label))
        if (k in e.change) rows.push([l, String(p[k as "name"] || "Empty"), String(e.change[k as "name"] || "Empty")]);
      if (e.change.category_id !== undefined) {
        const name = (id: string | null) => all.find((c) => c.id === id)?.name ?? "None";
        rows.push(["Category", name(p.category_id), name(e.change.category_id)]);
      }
      if (e.change.featured !== undefined)
        rows.push(["Featured", p.featured ? "Yes" : "No", e.change.featured ? "Yes" : "No"]);
      for (const [k, v] of Object.entries(e.change.details ?? {})) {
        const f = fields.find((x) => x.key === k)!,
          now = (p.details as Record<string, Value>)[k];
        rows.push([f.label, now === undefined ? "Empty" : showValue(f, now), v === null ? "Empty" : showValue(f, v)]);
      }
      return {
        title: `Change ${p.name}`,
        action: "Save changes",
        facts: [],
        table: changed(rows),
        warnings: p.web_status === "published" ? ["Customers see this after you publish the changes."] : [],
        fields: (["name", "short_description", "description", "care_instructions"] as const).flatMap((k): Field[] =>
          k in e.change
            ? [
                {
                  name: `change.${k}`,
                  label: label[k]!,
                  type: k === "name" ? "text" : "textarea",
                  value: e.change[k],
                  full: true,
                },
              ]
            : [],
        ),
        version: p.updated_at,
        entity: ["product", e.id],
      };
    },
    act: async (t, e) => {
      const p = await products.save(t.actor, e.id, e.change);
      return {
        text: `${p.name} is saved.${p.web_status === "published" ? " Publish the changes when you are ready." : ""}`,
        href: `/admin/products/${e.id}`,
        label: "Open product",
        entity: ["product", e.id],
      };
    },
  }),
  changing({
    name: "set_prices",
    module: "Pricing",
    title: "Set selling prices",
    about:
      "Set the selling price of one or more products, in US dollars. Give a price, or margin_percent to use the price that leaves this margin. Products without a landed cost need a price.",
    roles: ["sales"],
    input: z.object({
      items: z
        .array(z.object({ product: record("Product or variant"), price: nullish(money) }))
        .min(1)
        .max(100),
      margin_percent: nullish(z.number().min(1).max(95)),
      reason: phrase(500),
    }),
    exact: z.object({
      prices: z
        .array(z.object({ variant_id: uuid, price_minor: minor }))
        .min(1)
        .max(300),
      reason: onePrice.shape.reason,
    }),
    prepare: async (t, i) => {
      const { rows } = await reads.pricing(t.actor),
        { variants } = await reads.options(t.actor),
        prices: { variant_id: string; price_minor: number }[] = [];
      for (const x of i.items) {
        const exact = variants.find((v) => v.id === x.product || v.sku.toLowerCase() === x.product.toLowerCase()),
          mine = exact ? [exact] : variants.filter((v) => v.product_id === "");
        if (!exact) {
          const p = await pickProduct(t, x.product);
          mine.push(...variants.filter((v) => v.product_id === p.id));
        }
        for (const v of mine) {
          let price_minor = x.price === undefined ? undefined : cents(x.price);
          if (price_minor === undefined) {
            if (!i.margin_percent) throw invalid("Say the price, or the margin to aim for.");
            if (!rows.find((r) => r.variant_id === v.id)?.cost)
              throw invalid(`${v.label} has no landed cost yet, so say its price instead of a margin.`);
            price_minor = (
              await costing.quotePrice(t.actor, v.id, { target_margin_bp: Math.round(i.margin_percent * 100) })
            )?.suggested_price_minor;
          }
          if (price_minor) prices.push({ variant_id: v.id, price_minor });
        }
      }
      return {
        exact: {
          prices,
          reason: i.reason ?? (i.margin_percent ? `For a ${i.margin_percent}% margin` : ""),
        },
      };
    },
    look: async (t, e) => {
      const { rows } = await reads.pricing(t.actor),
        lines = [];
      for (const p of e.prices) {
        const r = rows.find((x) => x.variant_id === p.variant_id);
        if (!r) throw invalid("One of these products is no longer there.");
        const q = r.cost ? await costing.quotePrice(t.actor, p.variant_id, { price_minor: p.price_minor }) : null;
        lines.push({ ...p, r, margin: q ? q.result.contributionMarginBp / 100 : null });
      }
      return {
        title: e.prices.length === 1 ? "Set price" : `Set ${e.prices.length} prices`,
        action: e.prices.length === 1 ? "Set price" : "Set prices",
        facts: e.reason ? [["Why", e.reason]] : [],
        table: {
          columns: ["Product", "Now", "After", "Margin"],
          rows: lines.map((l) => [
            title(l.r),
            usd(l.r.price_minor) || "None",
            usd(l.price_minor),
            l.margin === null ? "No cost yet" : `${l.margin.toFixed(1)}%`,
          ]),
        },
        warnings: [
          ...lines
            .filter((l) => l.margin !== null && l.margin < 0)
            .map((l) => `${title(l.r)} would lose money at this price.`),
          "On a published product, customers see the new price after you publish its changes.",
        ],
        fields: [
          {
            name: "prices",
            label: "Prices",
            type: "rows",
            columns: [{ name: "price_minor", label: "Price in dollars", type: "money", required: true }],
            rows: lines.map((l) => ({
              label: title(l.r),
              fixed: { variant_id: l.variant_id },
              values: { price_minor: l.price_minor },
            })),
          },
        ],
        ...(e.prices.length > 1
          ? { level: "high" as const }
          : { entity: ["variant", e.prices[0]!.variant_id] as [string, string] }),
      };
    },
    act: async (t, e) => {
      const { variants } = await reads.options(t.actor),
        text = await each(
          e.prices,
          (p) => variants.find((v) => v.id === p.variant_id)?.label ?? "",
          (p) => costing.setPrice(t.actor, p.variant_id, { price_minor: p.price_minor, reason: e.reason }),
          "priced",
        ),
        one = e.prices.length === 1 && variants.find((v) => v.id === e.prices[0]!.variant_id);
      return {
        text,
        href: one ? `/admin/products/${one.product_id}` : "/admin/pricing",
        label: one ? "Open product" : "Open pricing",
        ...(one ? { entity: ["product", one.product_id] as [string, string] } : {}),
      };
    },
  }),
  changing({
    name: "set_sale_price",
    module: "Pricing",
    title: "Prepare a sale price",
    about:
      "Give one product a sale price, or a discount in percent, from one day to another. The usual price stays next to it.",
    roles: ["sales"],
    input: z.object({
      product: record("Product"),
      sale_price: nullish(money),
      discount_percent: nullish(z.number().min(1).max(90)),
      from: nullish(date),
      to: nullish(date),
    }),
    exact: z.object({
      id: uuid,
      discount_bp: z.number().int().min(1).max(9000).nullable(),
      price_minor: minor.nullable(),
      from: z.iso.date().nullable(),
      to: z.iso.date().nullable(),
    }),
    prepare: async (t, i) => {
      if (i.sale_price === undefined && !i.discount_percent) throw invalid("Say the sale price or the discount.");
      return {
        exact: {
          id: (await pickProduct(t, i.product)).id,
          price_minor: i.sale_price === undefined ? null : cents(i.sale_price),
          discount_bp: i.discount_percent ? Math.round(i.discount_percent * 100) : null,
          from: i.from ?? null,
          to: i.to ?? null,
        },
      };
    },
    look: async (t, e) => {
      const { product: p, variants } = await products.editor(t.actor, e.id),
        lines = onSale(variants, e);
      return {
        title: `Sale price of ${p.name}`,
        action: "Save sale price",
        facts: [
          ["Starts", e.from ? day(e.from) : "At once"],
          ["Ends", e.to ? day(e.to) : "When you take it away"],
        ],
        table: {
          columns: ["Option", "Price", "On sale", "Landed cost"],
          rows: lines.map((l) => [l.v.title, usd(l.v.price_minor), usd(l.sale), usd(l.v.cost_minor) || "No cost yet"]),
        },
        warnings: [
          ...lines
            .filter((l) => l.v.cost_minor && l.sale < l.v.cost_minor)
            .map((l) => `${l.v.title} would sell below its cost.`),
          ...(p.web_status === "published" ? ["Customers see this after you publish the changes."] : []),
        ],
        fields: [
          { name: "from", label: "Starts on", type: "date", value: e.from },
          { name: "to", label: "Ends on", type: "date", value: e.to },
        ],
        version: p.updated_at,
        entity: ["product", e.id],
      };
    },
    act: async (t, e) => {
      const { variants } = await products.editor(t.actor, e.id);
      await products.saveVariants(t.actor, e.id, {
        variants: onSale(variants, e).map((l) => ({
          id: l.v.id,
          sale_price_minor: l.sale,
          sale_from: e.from ? dayStart(e.from).toISOString() : null,
          sale_to: e.to ? new Date(dayStart(addDays(e.to, 1)).getTime() - 1000).toISOString() : null,
        })),
      });
      return {
        text: "The sale price is saved.",
        href: `/admin/products/${e.id}`,
        label: "Open product",
        entity: ["product", e.id],
      };
    },
  }),
  changing({
    name: "add_product_photos",
    module: "Products",
    title: "Add attached photos to a product",
    about: "Puts photos the person attached to the conversation on a product. Use the file ids from the message.",
    roles: ["sales", "procurement"],
    input: z.object({ product: record("Product"), files: z.array(z.uuid()).min(1).max(20) }),
    exact: z.object({ id: uuid, files: z.array(uuid).min(1).max(20) }),
    prepare: async (t, i) => {
      for (const f of i.files)
        if (!(await fileOf(t, f)).mime.startsWith("image/")) throw invalid("Only pictures can be product photos.");
      return { exact: { id: (await pickProduct(t, i.product)).id, files: i.files } };
    },
    look: async (t, e) => {
      const f = await products.editor(t.actor, e.id),
        docs = await Promise.all(e.files.map((x) => fileOf(t, x)));
      return {
        title: `Add ${docs.length === 1 ? "a photo" : `${docs.length} photos`} to ${f.product.name}`,
        action: docs.length === 1 ? "Add photo" : "Add photos",
        facts: [
          ["Photos now", String(f.photos.length)],
          ["New", docs.map((d) => d.filename).join(", ")],
        ],
        entity: ["product", e.id],
      };
    },
    act: async (t, e) => {
      const from = (await products.editor(t.actor, e.id)).photos.length;
      await write(t.actor, async (tx) => {
        for (const [i, id] of e.files.entries())
          await base.update(tx, "documents", id, {
            owner_type: "product",
            owner_id: e.id,
            kind: "photo",
            sort: from + i,
          });
        await base.update(tx, "products", e.id, { updated_at: new Date() });
        await audit(tx, t.actor, "product.photos_added", "product", e.id, { count: e.files.length });
      });
      return {
        text: `${e.files.length === 1 ? "The photo is" : "The photos are"} added. Describe ${e.files.length === 1 ? "it" : "them"} for people who cannot see.`,
        href: `/admin/products/${e.id}/edit?step=photos`,
        label: "Open photos",
        entity: ["product", e.id],
      };
    },
  }),
  changing({
    name: "publish_products",
    module: "Website",
    title: "Publish products on the website",
    about:
      "Approve and publish products, or the changes of published ones. Every product is checked against all rules; those that are not ready are left out and named. all_ready publishes everything that is ready.",
    level: "high",
    roles: ["sales"],
    input: z.object({ products: nullish(several), all_ready: nullish(z.boolean()), coming_soon: nullish(z.boolean()) }),
    exact: z.object({ ids: z.array(uuid).min(1).max(100), mode: z.enum(["sell", "coming_soon"]) }),
    prepare: async (t, i) => {
      let ids: string[];
      if (i.products) ids = (await names(t, i.products)).map((p) => p.id);
      else if (i.all_ready) {
        const pages = await Promise.all(
          ["draft", "changed"].map((website) => reads.products(t.actor, { status: ["draft", "active"], website })),
        );
        ids = [...new Set(pages.flatMap((p) => p.rows.map((r) => r.id)))];
      } else throw invalid("Say which products to publish.");
      const ready = [],
        left: string[] = [];
      for (const id of ids) {
        const f = await products.editor(t.actor, id);
        // Coming Soon has shorter rules, which are checked again when it is published.
        const open = i.coming_soon ? [] : blockers(f);
        if (open.length) left.push(`${f.product.name}: ${open[0]!.message}`);
        else ready.push(id);
      }
      if (!ready.length)
        throw invalid(
          left.length
            ? `Nothing is ready to publish. ${left.slice(0, 5).join(" ")}`
            : "Everything is already published.",
        );
      return { exact: { ids: ready, mode: i.coming_soon ? ("coming_soon" as const) : ("sell" as const) } };
    },
    look: async (t, e) => {
      const rows = [],
        versions = [];
      for (const id of e.ids) {
        const f = await products.editor(t.actor, id);
        versions.push([f.product.updated_at, blockers(f).length]);
        rows.push([
          f.product.name,
          f.variants.map((v) => usd(v.sale_price_minor ?? v.price_minor)).filter(Boolean)[0] ?? "None",
          String(f.variants.reduce((n, v) => n + v.free, 0)),
          f.live ? "Changes" : "New",
        ]);
      }
      return {
        title: `Publish ${e.ids.length === 1 ? rows[0]![0] : `${e.ids.length} products`}`,
        action: "Approve and publish",
        facts: [["How", e.mode === "sell" ? "Customers can buy" : "Coming soon, not for sale yet"]],
        table: { columns: ["Product", "Price", "Free", "What"], rows },
        warnings: ["Customers see this right after you confirm."],
        version: versions,
        ...(e.ids.length === 1 ? { entity: ["product", e.ids[0]!] as [string, string] } : {}),
      };
    },
    act: async (t, e) => {
      const { products: all } = await reads.options(t.actor);
      return {
        text: await each(
          e.ids,
          (id) => all.find((p) => p.id === id)?.name ?? "",
          (id) => publishing.publish(t.actor, id, { mode: e.mode, note: "" }),
          e.ids.length === 1 ? "is published" : "are published",
        ),
        href: e.ids.length === 1 ? `/admin/products/${e.ids[0]}` : "/admin/products?website=published",
        label: "See published products",
        ...(e.ids.length === 1 ? { entity: ["product", e.ids[0]!] as [string, string] } : {}),
      };
    },
  }),
  ...(["unpublish", "archive"] as const).map((what) =>
    changing({
      name: `${what}_products`,
      module: "Website",
      title: what === "archive" ? "Archive products" : "Take products off the website",
      about:
        what === "archive"
          ? "Put products away that are no longer sold. Their orders, stock history and bills stay. It can be undone. Nothing is ever deleted."
          : "Take products off the website. They stay in the admin and can be published again.",
      level: "high",
      roles: ["sales"],
      input: z.object({ products: several, why: phrase(500) }),
      exact: z.object({ ids: z.array(uuid).min(1).max(100), note: z.string().max(500) }),
      prepare: async (t, i) => ({
        exact: { ids: (await names(t, i.products)).map((p) => p.id), note: i.why ?? "" },
      }),
      look: async (t, e) => {
        const rows = [];
        for (const id of e.ids) {
          const f = await products.editor(t.actor, id);
          rows.push([
            f.product.name,
            words(f.product.web_status),
            String(f.variants.reduce((n, v) => n + v.on_hand, 0)),
          ]);
        }
        return {
          title: `${what === "archive" ? "Archive" : "Unpublish"} ${e.ids.length === 1 ? rows[0]![0] : `${e.ids.length} products`}`,
          action: what === "archive" ? "Archive" : "Unpublish",
          facts: [],
          table: { columns: ["Product", "Website", "On hand"], rows },
          warnings: [
            "Customers no longer see them.",
            ...(what === "archive" && rows.some((r) => Number(r[2]) > 0)
              ? ["Some still have stock on the shelf."]
              : []),
          ],
          fields: [{ name: "note", label: "Why", value: e.note, full: true }],
          ...(e.ids.length === 1 ? { entity: ["product", e.ids[0]!] as [string, string] } : {}),
        };
      },
      act: async (t, e) => {
        const { products: all } = await reads.options(t.actor);
        return {
          text: await each(
            e.ids,
            (id) => all.find((p) => p.id === id)?.name ?? "",
            (id) => publishing.unpublish(t.actor, id, e.note, what === "archive"),
            what === "archive" ? "archived" : "taken off the website",
          ),
          href: `/admin/products?${what === "archive" ? "status=archived" : "website=unpublished"}`,
          label: "Open products",
          ...(e.ids.length === 1 ? { entity: ["product", e.ids[0]!] as [string, string] } : {}),
        };
      },
    }),
  ),
  changing({
    name: "create_category",
    module: "Settings",
    title: "Add a category",
    about: "Add a product category, or a category inside another one. Check with get_choices that it does not exist.",
    roles: ["sales"],
    input: z.object({
      name: z.string().trim().min(1).max(80),
      inside: nullish(record("Category")),
      local_name: phrase(80).describe("The name in Telugu, only when the person gave it."),
      description: phrase(1000),
    }),
    exact: category,
    prepare: async (t, i) => ({
      exact: {
        name: i.name,
        parent_id: i.inside ? (await pickCategory(t, i.inside)).id : null,
        name_local: i.local_name ?? "",
        description: i.description ?? "",
      },
    }),
    look: async (t, e) => {
      const all = await config.categories(t.actor);
      return {
        title: "Add category",
        action: "Add category",
        facts: [
          ["Name", e.name],
          ["Inside", all.find((c) => c.id === e.parent_id)?.name ?? "It is a main category"],
          ["On the website", e.show_on_site ? "Yes, once it has products" : "No"],
        ],
        warnings: all.some((c) => c.name.toLowerCase() === e.name.toLowerCase() && c.parent_id === e.parent_id)
          ? [`There is already a category called ${e.name} here.`]
          : [],
        fields: [
          { name: "name", label: "Name", value: e.name, required: true },
          {
            name: "parent_id",
            label: "Inside",
            type: "select",
            value: e.parent_id,
            empty: "Main category",
            options: all.map((c) => ({ value: c.id, label: c.name })),
          },
          { name: "description", label: "Description", type: "textarea", value: e.description },
          { name: "show_on_site", label: "Show on the website", type: "checkbox", value: e.show_on_site },
        ],
      };
    },
    act: async (t, e) => {
      const c = await config.saveCategory(t.actor, null, e);
      return {
        text: `The category ${c.name} is added.`,
        href: "/admin/categories",
        label: "Open categories",
        entity: ["category", c.id],
      };
    },
  }),
  changing({
    name: "create_collection",
    module: "Website",
    title: "Add a collection",
    about: "Make a collection of products, such as Wedding or Festive, that the website can show.",
    roles: ["sales"],
    input: z.object({
      name: z.string().trim().min(1).max(80),
      description: phrase(1000),
      products: nullish(several),
      featured: nullish(z.boolean()),
    }),
    exact: collection,
    prepare: async (t, i) => ({
      exact: {
        name: i.name,
        description: i.description ?? "",
        featured: i.featured ?? false,
        product_ids: i.products ? (await names(t, i.products)).map((p) => p.id) : [],
      },
    }),
    look: async (t, e) => {
      const { products: all } = await reads.options(t.actor);
      return {
        title: "Add collection",
        action: "Add collection",
        facts: [
          ["Name", e.name],
          ["Products", e.product_ids?.map((id) => all.find((p) => p.id === id)?.name).join(", ") || "None yet"],
          ["Featured", e.featured ? "Yes" : "No"],
        ],
        fields: [
          { name: "name", label: "Name", value: e.name, required: true },
          { name: "description", label: "Description", type: "textarea", value: e.description },
          { name: "featured", label: "Featured", type: "checkbox", value: e.featured },
        ],
      };
    },
    act: async (t, e) => {
      const c = await config.saveCollection(t.actor, null, e);
      return {
        text: `The collection ${c.name} is added.`,
        href: `/admin/collections/${c.id}`,
        label: "Open collection",
        entity: ["collection", c.id],
      };
    },
  }),
  changing({
    name: "update_announcement",
    module: "Website",
    title: "Change the announcement on the website",
    about: "Change the line at the top of every page of the website and publish it. An empty text takes it away.",
    level: "high",
    roles: ["sales"],
    input: z.object({
      text: z.string().trim().max(200),
      link: phrase(300).describe("A path of the website, such as /shop."),
    }),
    exact: z.object({ text: z.string().trim().max(200), link: z.string().trim().max(300) }),
    prepare: async (_t, i) => ({ exact: { text: i.text, link: i.link ?? "" } }),
    look: async (t, e) => {
      const now = (await website.parts(t.actor)).parts.find((p) => p.key === "announcement"),
        d = (now?.draft ?? {}) as { text?: string; link?: string };
      return {
        title: "Change announcement",
        action: "Publish announcement",
        facts: [
          ["Now", d.text || "None"],
          ["After", e.text || "None"],
          ...(e.link ? [["Leads to", e.link] as [string, string]] : []),
        ],
        warnings: ["Every visitor sees this right after you confirm."],
        fields: [
          { name: "text", label: "Text", value: e.text, full: true },
          { name: "link", label: "Leads to", value: e.link },
        ],
        version: now?.updated_at,
      };
    },
    act: async (t, e) => {
      await website.save(t.actor, "announcement", { ...e, from: null, to: null, hidden: !e.text });
      await website.publish(t.actor, ["announcement"], "");
      return { text: "The announcement is live.", href: "/admin/website/announcement", label: "Open announcement" };
    },
  }),
  // Settings
  changing({
    name: "add_product_attribute",
    module: "Settings",
    title: "Add a product field",
    about:
      "Add a field that products are described with, such as Blouse Piece. kind choice needs its choices. Only an administrator can.",
    roles: ["admin"],
    input: z.object({
      label: z.string().trim().min(1).max(80),
      kind: z.enum(KINDS),
      choices: nullish(z.array(z.string().trim().min(1).max(80)).max(60)),
      required: nullish(z.boolean()),
      filter_on_website: nullish(z.boolean()),
      categories: nullish(z.array(record("Category")).max(40)).describe("Leave out for all categories."),
    }),
    exact: z.object({ field, choices: z.array(z.string().trim().min(1).max(80)).max(60) }),
    prepare: async (t, i) => {
      const pick = i.kind === "choice" || i.kind === "multi_choice";
      if (pick && !i.choices?.length) throw invalid("Say which choices the list has.");
      const where = [];
      for (const c of i.categories ?? []) where.push((await pickCategory(t, c)).id);
      return {
        exact: {
          field: {
            entity: "product" as const,
            label: i.label,
            kind: i.kind,
            required: i.required ?? false,
            show_as_filter: i.filter_on_website ?? false,
            all_categories: !where.length,
            categories: where.map((category_id) => ({ category_id })),
          },
          choices: pick ? i.choices! : [],
        },
      };
    },
    look: async (t, e) => {
      const { fields } = await config.configuration(t.actor, "product"),
        all = await config.categories(t.actor);
      return {
        title: "Add product field",
        action: "Add field",
        facts: [
          ["Name", e.field.label],
          ["Kind", words(e.field.kind)],
          ...(e.choices.length ? [["Choices", e.choices.join(", ")] as [string, string]] : []),
          ["Must be answered", e.field.required ? "Yes" : "No"],
          [
            "For",
            e.field.categories?.map((c) => all.find((x) => x.id === c.category_id)?.name).join(", ") ||
              "All categories",
          ],
          ["Filter on the website", e.field.show_as_filter ? "Yes" : "No"],
        ],
        warnings: fields.some((f) => f.label.toLowerCase() === e.field.label.toLowerCase())
          ? [`There is already a field called ${e.field.label}.`]
          : [],
        fields: [
          { name: "field.label", label: "Name", value: e.field.label, required: true },
          { name: "field.required", label: "Must be answered", type: "checkbox", value: e.field.required },
          {
            name: "field.show_as_filter",
            label: "Filter on the website",
            type: "checkbox",
            value: e.field.show_as_filter,
          },
        ],
      };
    },
    act: async (t, e) => {
      const f = await config.saveField(t.actor, null, e.field);
      for (const label of e.choices) await config.saveChoice(t.actor, f.id, null, choice.parse({ label }));
      return {
        text: `The field ${f.label} is added.`,
        href: "/admin/settings/fields",
        label: "Open fields",
        entity: ["field", f.id],
      };
    },
  }),
  changing({
    name: "add_dropdown_choice",
    module: "Settings",
    title: "Add choices to a list",
    about: "Add one or more choices to an existing product field, such as Teal to Color. Only an administrator can.",
    roles: ["admin"],
    input: z.object({ field: record("Field"), choices: z.array(z.string().trim().min(1).max(80)).min(1).max(30) }),
    exact: z.object({ id: uuid, choices: z.array(z.string().trim().min(1).max(80)).min(1).max(30) }),
    prepare: async (t, i) => {
      const { fields } = await config.configuration(t.actor, "product"),
        f = choose(fields, i.field, "Field", (x) => ({ id: x.id, label: x.label, names: [x.label, x.key] }));
      if (!["choice", "multi_choice"].includes(f.kind)) throw invalid(`${f.label} has no list of choices.`);
      const fresh = i.choices.filter(
        (c) => !f.choices.some((x) => x.active && x.label.toLowerCase() === c.toLowerCase()),
      );
      if (!fresh.length) throw invalid(`${f.label} already has ${i.choices.join(" and ")}.`);
      return { exact: { id: f.id, choices: fresh } };
    },
    look: async (t, e) => {
      const f = (await config.configuration(t.actor, "product")).fields.find((x) => x.id === e.id);
      if (!f) throw invalid("This field is no longer there.");
      return {
        title: `Add to ${f.label}`,
        action: e.choices.length === 1 ? "Add choice" : "Add choices",
        facts: [
          ["New", e.choices.join(", ")],
          [
            "There now",
            f.choices
              .filter((c) => c.active)
              .map((c) => c.label)
              .join(", ") || "None",
          ],
        ],
        entity: ["field", e.id],
      };
    },
    act: async (t, e) => {
      for (const label of e.choices) await config.saveChoice(t.actor, e.id, null, choice.parse({ label }));
      return {
        text: `${e.choices.join(", ")} ${e.choices.length === 1 ? "is" : "are"} added.`,
        href: "/admin/settings/fields",
        label: "Open fields",
        entity: ["field", e.id],
      };
    },
  }),
  changing({
    name: "change_rules",
    module: "Settings",
    title: "Change the low-stock level or target margin",
    about:
      "Change business rules: from how many units stock counts as low, the target margin, or after how many days stock is old. Only an administrator can.",
    roles: ["admin"],
    input: z.object({
      low_stock_at: nullish(z.number().int().min(0).max(1000)),
      target_margin_percent: nullish(z.number().min(1).max(95)),
      old_stock_after_days: nullish(z.number().int().min(1).max(3650)),
    }),
    exact: z.object({
      settings: z
        .object({
          lowStockAt: z.number().int().min(0).max(1000),
          targetMarginBp: z.number().int().min(100).max(9500),
          agingDays: z.number().int().min(1).max(3650),
        })
        .partial(),
    }),
    prepare: async (_t, i) => {
      const settings = {
        ...(i.low_stock_at !== undefined && { lowStockAt: i.low_stock_at }),
        ...(i.target_margin_percent !== undefined && { targetMarginBp: Math.round(i.target_margin_percent * 100) }),
        ...(i.old_stock_after_days !== undefined && { agingDays: i.old_stock_after_days }),
      };
      if (!Object.keys(settings).length) throw invalid("Say what should change.");
      return { exact: { settings } };
    },
    look: async (t, e) => {
      const now = (await reads.settings(t.actor)).business.settings,
        rows: [string, string, string][] = [];
      if (e.settings.lowStockAt !== undefined)
        rows.push(["Stock is low from", `${now.lowStockAt} units`, `${e.settings.lowStockAt} units`]);
      if (e.settings.targetMarginBp !== undefined)
        rows.push(["Target margin", `${now.targetMarginBp / 100}%`, `${e.settings.targetMarginBp / 100}%`]);
      if (e.settings.agingDays !== undefined)
        rows.push(["Stock is old after", `${now.agingDays} days`, `${e.settings.agingDays} days`]);
      return { title: "Change rules", action: "Save rules", facts: [], table: changed(rows) };
    },
    act: async (t, e) => {
      await saveBusiness(t.actor, { settings: e.settings as never });
      return { text: "The rules are saved.", href: "/admin/settings/rules", label: "Open rules" };
    },
  }),
  changing({
    name: "update_supplier",
    module: "Suppliers",
    title: "Change a supplier",
    about: "Change contact, payment terms or tax number of a supplier.",
    roles: ["procurement"],
    input: z.object({ supplier: record("Supplier"), ...ABOUT_SUPPLIER }),
    exact: z.object({ id: uuid, change: z.object(ABOUT_SUPPLIER) }),
    prepare: async (t, i) => {
      const { supplier: said, ...change } = i;
      if (Object.values(change).every((v) => v === undefined)) throw invalid("Say what should change.");
      return { exact: { id: (await pickSupplier(t, said)).id, change } };
    },
    look: async (t, e) => {
      const s = await reads.supplier(t.actor, e.id),
        label = {
          name: "Name",
          contact_name: "Contact",
          phone: "Phone",
          email: "Email",
          tax_registration: "Tax number",
          payment_terms: "Terms",
          payment_terms_days: "Days to pay",
        },
        keys = plain(label).filter((k) => e.change[k] !== undefined);
      withChange(s, e.change);
      return {
        title: `Change ${s.name}`,
        action: "Save changes",
        facts: [],
        table: changed(keys.map((k) => [label[k], String(s[k] || "Empty"), String(e.change[k])])),
        version: s.updated_at,
        entity: ["supplier", e.id],
      };
    },
    act: async (t, e) => {
      const kept = withChange(await reads.supplier(t.actor, e.id), e.change);
      await suppliers.edit(t.actor, e.id, kept);
      return {
        text: `${kept.name} is saved.`,
        href: `/admin/suppliers/${e.id}`,
        label: "Open supplier",
        entity: ["supplier", e.id],
      };
    },
  }),
];
const plain = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
/** The supplier as the form would send it, with only what was said changed. */
const withChange = (s: object, change: object) =>
  supplier.parse({
    ...Object.fromEntries(Object.entries(s).filter(([k]) => k in supplier.shape && k !== "details")),
    ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)),
  });
const blockers = (f: Awaited<ReturnType<typeof products.editor>>) =>
  f.review.checks.filter((c) => !c.ok && c.severity === "blocker");
type Rows = Awaited<ReturnType<typeof products.editor>>["variants"];
function onSale(all: Rows, e: { discount_bp: number | null; price_minor: number | null }) {
  const lines = all
    .filter((v) => v.active && v.price_minor)
    .map((v) => ({ v, sale: e.price_minor ?? Math.round((v.price_minor! * (10_000 - e.discount_bp!)) / 10_000) }));
  if (!lines.length) throw invalid("This product has no price yet.");
  for (const l of lines)
    if (l.sale >= l.v.price_minor!) throw invalid(`The sale price must be under ${usd(l.v.price_minor)}.`);
  return lines;
}

const stock: Action[] = [
  changing({
    name: "adjust_stock",
    module: "Inventory",
    title: "Correct stock or record damage",
    about:
      "Add or take away units of one product, with a reason. damaged=true writes off units that cannot be sold. change is what to add (5) or take away (-2). For goods from a supplier use receive_goods.",
    roles: ["warehouse"],
    input: z.object({
      product: record("Product or variant"),
      change: z.number().int().min(-100_000).max(100_000),
      reason: z.string().trim().min(1).max(500).describe("As the person said it."),
      damaged: nullish(z.boolean()),
      bin: phrase(100),
    }),
    exact: adjustment.omit({ idempotency_key: true }),
    prepare: async (t, i) => ({
      exact: {
        variant_id: (await pickVariant(t, i.product)).id,
        bin_id: (await pickBin(t, i.bin)).id,
        quantity: i.damaged ? -Math.abs(i.change) : i.change,
        reason: i.reason,
        write_off: i.damaged ?? false,
        unit_cost_minor: null,
      },
    }),
    look: async (t, e) => {
      const v = await pickVariant(t, e.variant_id),
        b = (await reads.options(t.actor)).bins.find((x) => x.id === e.bin_id)!,
        rows = (await reads.stock(t.actor, { search: v.sku })).rows.filter((r) => r.variant_id === v.id),
        now = rows.reduce((n, r) => n + r.on_hand, 0);
      return {
        title: e.write_off ? "Write off damaged units" : "Correct stock",
        action: e.write_off ? "Write off" : "Correct stock",
        facts: [
          ["Product", v.label],
          ["Bin", b.label],
          ["Change", e.quantity > 0 ? `+${e.quantity}` : String(e.quantity)],
          ["On hand", `${now}, then ${now + e.quantity}`],
          ["Why", e.reason],
        ],
        warnings: [
          ...(now + e.quantity < 0 ? ["There are not that many units on hand."] : []),
          "The cost of the units is sent to your books.",
        ],
        fields: [
          { name: "quantity", label: "Change", type: "number", value: e.quantity, required: true },
          { name: "reason", label: "Why", value: e.reason, required: true, full: true },
        ],
        entity: ["variant", v.id],
      };
    },
    act: async (t, e, id) => {
      const v = await pickVariant(t, e.variant_id);
      await inventory.adjust(t.actor, { ...e, idempotency_key: id });
      return {
        text: `The stock of ${v.label} is corrected.`,
        href: `/admin/products/${v.product_id}`,
        label: "Open product",
        entity: ["product", v.product_id],
      };
    },
  }),
  changing({
    name: "transfer_stock",
    module: "Inventory",
    title: "Move stock to another bin",
    about: "Move units of one product from one bin to another.",
    roles: ["warehouse"],
    input: z.object({
      product: record("Product or variant"),
      quantity: z.number().int().min(1),
      from_bin: z.string().max(100),
      to_bin: z.string().max(100),
    }),
    exact: transfer.omit({ idempotency_key: true }),
    prepare: async (t, i) => ({
      exact: {
        variant_id: (await pickVariant(t, i.product)).id,
        from_bin_id: (await pickBin(t, i.from_bin)).id,
        to_bin_id: (await pickBin(t, i.to_bin)).id,
        quantity: i.quantity,
      },
    }),
    look: async (t, e) => {
      const o = await reads.options(t.actor),
        bin = (id: string) => o.bins.find((b) => b.id === id)?.label ?? "";
      return {
        title: "Move stock",
        action: "Move stock",
        facts: [
          ["Product", o.variants.find((v) => v.id === e.variant_id)?.label ?? ""],
          ["Units", String(e.quantity)],
          ["From", bin(e.from_bin_id)],
          ["To", bin(e.to_bin_id)],
        ],
        fields: [{ name: "quantity", label: "Units", type: "number", value: e.quantity, required: true }],
        entity: ["variant", e.variant_id],
      };
    },
    act: async (t, e, id) => {
      await inventory.transfer(t.actor, { ...e, idempotency_key: id });
      return {
        text: "The stock is moved.",
        href: "/admin/inventory",
        label: "Open stock",
        entity: ["variant", e.variant_id],
      };
    },
  }),
  changing({
    name: "receive_goods",
    module: "Inventory",
    title: "Receive goods of a shipment",
    about:
      "Count in the goods of a shipment that was delivered. all_good=true when everything arrived in good order, but only if the person said so. Otherwise give the counts of every product.",
    level: "high",
    roles: ["warehouse"],
    input: z.object({
      shipment: record("Shipment"),
      all_good: nullish(z.boolean()),
      counts: nullish(
        z
          .array(
            z.object({
              product: z.string().max(200),
              good: z.number().int().min(0),
              damaged: nullish(z.number().int().min(0)),
              rejected: nullish(z.number().int().min(0)),
              missing: nullish(z.number().int().min(0)),
            }),
          )
          .max(200),
      ),
      bin: phrase(100),
    }),
    exact: receipt.omit({ idempotency_key: true }).extend({ id: uuid }),
    prepare: async (t, i) => {
      const h = await reads.shipment(t.actor, (await pickShipment(t, i.shipment)).id),
        bin = await pickBin(t, i.bin, h.warehouse_id),
        left = h.lines.map((l) => ({ ...l, left: l.quantity - l.received - l.missing })).filter((l) => l.left > 0);
      if (h.status !== "delivered")
        throw invalid(
          h.status === "inspected" ? `${h.number} is already counted.` : `Mark ${h.number} as delivered first.`,
        );
      if (!i.all_good && !i.counts?.length)
        throw invalid(
          `Say how many arrived in good order: ${left.map((l) => `${l.left} of ${l.description}`).join(", ")}.`,
        );
      const lines = left.flatMap((l) => {
        const c = i.counts?.find(
          (x) => l.description.toLowerCase().includes(x.product.toLowerCase()) || l.variant_id === x.product,
        );
        if (!c && !i.all_good) return [];
        return [
          {
            shipment_line_id: l.id,
            bin_id: bin.id,
            batch_number: "",
            accepted: c?.good ?? l.left,
            damaged: c?.damaged ?? 0,
            rejected: c?.rejected ?? 0,
            missing: c?.missing ?? 0,
            note: "",
          },
        ];
      });
      if (!lines.length) throw invalid("None of these products is in this shipment.");
      return { exact: { id: h.id, note: "", lines } };
    },
    look: async (t, e) => {
      const h = await reads.shipment(t.actor, e.id),
        lines = e.lines.map((l) => ({ ...l, of: h.lines.find((x) => x.id === l.shipment_line_id)! }));
      return {
        title: `Receive ${h.number}`,
        action: "Receive goods",
        facts: [
          ["Supplier", h.supplier?.name ?? ""],
          ["Bin", h.bins.find((b) => b.id === e.lines[0]!.bin_id)?.label ?? ""],
        ],
        table: {
          columns: ["Product", "Expected", "Good", "Damaged", "Sent back", "Missing"],
          rows: lines.map((l) => [
            l.of.description,
            String(l.of.quantity - l.of.received - l.of.missing),
            ...[l.accepted, l.damaged, l.rejected, l.missing].map(String),
          ]),
        },
        warnings: ["Only good units go on the shelf and can be sold."],
        fields: [
          {
            name: "lines",
            label: "Counted",
            type: "rows",
            columns: (
              [
                ["accepted", "Good"],
                ["damaged", "Damaged"],
                ["rejected", "Sent back"],
                ["missing", "Missing"],
              ] as const
            ).map(([name, label]) => ({ name, label, type: "number" as const })),
            rows: lines.map(({ of, accepted, damaged, rejected, missing, ...fixed }) => ({
              label: of.description,
              fixed,
              values: { accepted, damaged, rejected, missing },
            })),
          },
        ],
        version: [h.status, h.lines.map((l) => [l.received, l.missing])],
        entity: ["shipment", e.id],
        form: `/admin/shipments/${e.id}#lines`,
      };
    },
    act: async (t, { id: shipment, ...e }, id) => {
      const r = await receiving.receive(t.actor, shipment, { ...e, idempotency_key: id });
      return {
        text: `Receipt ${r.number} is saved.`,
        href: `/admin/shipments/${shipment}`,
        label: "Open shipment",
        entity: ["shipment", shipment],
      };
    },
  }),
  changing({
    name: "update_shipment",
    module: "Shipping",
    title: "Add tracking to a shipment, or say where it is",
    about:
      "Change carrier, tracking number, airway bill or expected day of a shipment from a supplier, or move it on: dispatched, in_transit, customs_clearance, released, delivered. Only say delivered when the person says it arrived. For parcels to customers use ship_order.",
    roles: ["procurement", "warehouse"],
    input: z.object({
      shipment: record("Shipment"),
      carrier: phrase(100),
      tracking_number: phrase(100),
      airway_bill: phrase(100),
      expected_on: nullish(date),
      now: nullish(shipmentMove.shape.status),
    }),
    exact: z.object({
      id: uuid,
      change: shipmentEdit.pick({ carrier: true, tracking_number: true, airway_bill: true, expected_at: true }),
      status: shipmentMove.shape.status.nullable(),
    }),
    prepare: async (t, i) => {
      const h = await reads.shipment(t.actor, (await pickShipment(t, i.shipment)).id);
      return {
        exact: {
          id: h.id,
          change: {
            carrier: i.carrier ?? h.carrier,
            tracking_number: i.tracking_number ?? h.tracking_number,
            airway_bill: i.airway_bill ?? h.airway_bill,
            expected_at: i.expected_on ?? h.expected_at,
          },
          status: i.now ?? null,
        },
      };
    },
    look: async (t, e) => {
      const h = await reads.shipment(t.actor, e.id),
        word = await statusWord(t, "shipment"),
        rows: [string, string, string][] = (
          [
            ["Carrier", h.carrier, e.change.carrier],
            ["Tracking number", h.tracking_number, e.change.tracking_number],
            ["Airway bill", h.airway_bill, e.change.airway_bill],
            ["Expected", day(h.expected_at), day(e.change.expected_at)],
            ["Status", word(h.status), e.status ? word(e.status) : word(h.status)],
          ] as [string, string, string][]
        )
          .filter(([, a, b]) => a !== b)
          .map(([l, a, b]) => [l, a || "Empty", b || "Empty"]);
      if (!rows.length) throw invalid("That is already how it is.");
      return {
        title: `Change ${h.number}`,
        action: "Save shipment",
        facts: [["Supplier", h.supplier?.name ?? ""]],
        table: changed(rows),
        fields: [
          { name: "change.carrier", label: "Carrier", value: e.change.carrier },
          { name: "change.tracking_number", label: "Tracking number", value: e.change.tracking_number },
          { name: "change.expected_at", label: "Expected on", type: "date", value: e.change.expected_at },
        ],
        entity: ["shipment", e.id],
      };
    },
    act: async (t, e) => {
      const h = await reads.shipment(t.actor, e.id),
        same = (["carrier", "tracking_number", "airway_bill", "expected_at"] as const).every(
          (k) => h[k] === e.change[k],
        );
      if (!same) await shipments.edit(t.actor, e.id, e.change);
      if (e.status) await shipments.move(t.actor, e.id, e.status, "");
      return {
        text: `${h.number} is saved.`,
        href: `/admin/shipments/${e.id}`,
        label: "Open shipment",
        entity: ["shipment", e.id],
      };
    },
  }),
  changing({
    name: "move_purchase_order",
    module: "Purchasing",
    title: "Approve, send or cancel a purchase order",
    about: "Approve a draft purchase order, send an approved one to its supplier, or cancel it.",
    level: "high",
    roles: ["procurement"],
    input: z.object({
      purchase_order: record("Purchase order"),
      to: z.enum(["approved", "sent", "cancelled"]),
      note: phrase(1000),
    }),
    exact: poMove.extend({ id: uuid }),
    prepare: async (t, i) => ({
      exact: { id: (await pickPurchaseOrder(t, i.purchase_order)).id, status: i.to, note: i.note ?? "" },
    }),
    look: async (t, e) => {
      const o = await reads.purchaseOrder(t.actor, e.id),
        word = await statusWord(t, "purchase_order"),
        verb = { approved: "Approve", sent: "Send", cancelled: "Cancel", draft: "", closed: "" }[e.status];
      return {
        title: `${verb} ${o.number}`,
        action: `${verb} order`,
        facts: [
          ["Supplier", o.supplier?.name ?? ""],
          ["Total", cash(o.total_minor, o.currency)],
          ["Status", `${word(o.status)}, then ${word(e.status)}`],
        ],
        table: {
          columns: ["Product", "Units", "Each"],
          rows: o.lines.map((l) => [l.description, String(l.quantity), cash(l.unit_cost_minor, o.currency)]),
        },
        warnings:
          e.status === "sent"
            ? [
                o.portal
                  ? `An email goes to ${o.supplier?.email}.`
                  : "The supplier has no login here. Send the PDF yourself.",
              ]
            : [],
        fields: [{ name: "note", label: "Note", value: e.note, full: true }],
        entity: ["purchase_order", e.id],
      };
    },
    act: async (t, e) => {
      const o = await purchaseOrders.staffMove(t.actor, e.id, e.status, e.note);
      return {
        text: `${o.number} is ${e.status}.`,
        href: `/admin/purchase-orders/${e.id}`,
        label: "Open order",
        entity: ["purchase_order", e.id],
      };
    },
  }),
  changing({
    name: "approve_bill",
    module: "Purchasing",
    title: "Approve a supplier bill",
    about: "Approve a supplier bill that matches its order, so it counts as money you owe. It pays nothing.",
    level: "high",
    roles: ["finance"],
    input: z.object({ bill: record("Bill") }),
    exact: z.object({ id: uuid }),
    prepare: async (t, i) => ({ exact: { id: (await pickBill(t, i.bill)).id } }),
    look: async (t, e) => {
      const b = await reads.bill(t.actor, e.id),
        word = await statusWord(t, "supplier_bill");
      if (b.status !== "matched")
        throw conflict(
          ["submitted", "on_hold"].includes(b.status)
            ? `${b.number} does not match its order yet. Match it on its page first.`
            : `${b.number} is ${word(b.status).toLowerCase()} already.`,
        );
      return {
        title: `Approve ${b.number}`,
        action: "Approve bill",
        facts: [
          ["Supplier", b.supplier?.name ?? ""],
          ["Their number", b.supplier_invoice_number],
          ["Total", cash(b.total_minor, b.currency)],
          ["Due", day(b.due_date)],
          ["Status", word(b.status)],
        ],
        warnings: ["It goes to your books when you confirm."],
        entity: ["supplier_bill", e.id],
      };
    },
    act: async (t, e) => {
      await bills.approve(t.actor, e.id);
      return {
        text: "The bill is approved.",
        href: `/admin/bills/${e.id}`,
        label: "Open bill",
        entity: ["supplier_bill", e.id],
      };
    },
  }),
  changing({
    name: "record_supplier_payment",
    module: "Purchasing",
    title: "Write down a payment you made to a supplier",
    about:
      "Write down a payment or an advance that the person already made at the bank or in cash. This never sends money. Needs a bill, or a purchase order for an advance. Ask for the amount, how it was paid, the reference and the day if they are missing; never make up a reference.",
    level: "high",
    roles: ["finance"],
    input: z.object({
      bill: nullish(record("Bill")),
      purchase_order: nullish(record("Purchase order")),
      amount: money,
      paid_with: z.string().trim().min(1).max(100),
      reference: z.string().trim().min(1).max(200),
      paid_on: date,
    }),
    exact: payment.omit({ idempotency_key: true }),
    prepare: async (t, i) => {
      if (!i.bill && !i.purchase_order) throw invalid("Say which bill or purchase order this payment is for.");
      return {
        exact: {
          bill_id: i.bill ? (await pickBill(t, i.bill)).id : null,
          purchase_order_id: i.bill ? null : (await pickPurchaseOrder(t, i.purchase_order!)).id,
          amount_minor: cents(i.amount),
          method: i.paid_with,
          reference: i.reference,
          paid_on: i.paid_on,
        },
      };
    },
    look: async (t, e) => {
      const b = e.bill_id ? await reads.bill(t.actor, e.bill_id) : null,
        o = b ? null : await reads.purchaseOrder(t.actor, e.purchase_order_id!),
        currency = (b ?? o)!.currency,
        left = b ? b.total_minor - b.credited_minor - b.paid_minor : null;
      return {
        title: b ? `Payment for ${b.number}` : `Advance for ${o!.number}`,
        action: "Record payment",
        facts: [
          ["Supplier", (b ?? o)!.supplier?.name ?? ""],
          ["Paid", cash(e.amount_minor, currency)],
          ...(left === null
            ? []
            : [["Still owed after it", cash(left - e.amount_minor, currency)] as [string, string]]),
          ["How", e.method],
          ["Reference", e.reference],
          ["Paid on", day(e.paid_on)],
        ],
        warnings: [
          "This writes down a payment you already made. It sends no money.",
          ...(left !== null && e.amount_minor > left ? ["That is more than what is still owed."] : []),
          ...(e.paid_on > today() ? ["The day is in the future."] : []),
        ],
        fields: [
          { name: "amount_minor", label: "Amount", type: "money", value: e.amount_minor, required: true },
          { name: "method", label: "How it was paid", value: e.method, required: true },
          { name: "reference", label: "Reference", value: e.reference, required: true },
          { name: "paid_on", label: "Paid on", type: "date", value: e.paid_on, required: true },
        ],
        entity: b ? ["supplier_bill", b.id] : ["purchase_order", o!.id],
      };
    },
    act: async (t, e, id) => {
      const p = await bills.recordPayment(t.actor, { ...e, idempotency_key: id });
      return {
        text: `Payment ${p.number} is written down.`,
        href: e.bill_id ? `/admin/bills/${e.bill_id}` : `/admin/purchase-orders/${e.purchase_order_id}`,
        label: e.bill_id ? "Open bill" : "Open order",
        entity: e.bill_id ? ["supplier_bill", e.bill_id] : ["purchase_order", e.purchase_order_id!],
      };
    },
  }),
];

const selling: Action[] = [
  changing({
    name: "start_picking",
    module: "Orders",
    title: "Start picking orders",
    about: "Move paid orders to picking.",
    roles: ["fulfillment", "sales"],
    input: z.object({ orders: z.array(record("Order")).min(1).max(50) }),
    exact: z.object({ ids: z.array(uuid).min(1).max(50) }),
    prepare: async (t, i) => {
      const ids = [];
      for (const o of i.orders) ids.push((await pickOrder(t, o)).id);
      return { exact: { ids: [...new Set(ids)] } };
    },
    look: async (t, e) => {
      const rows = await Promise.all(e.ids.map((id) => reads.order(t.actor, id))),
        word = await statusWord(t, "order"),
        wrong = rows.filter((o) => o.status !== "payment_confirmed" || o.cancel_requested_at);
      if (wrong.length)
        throw invalid(
          `${wrong.map((o) => `${o.number} is ${word(o.status).toLowerCase()}`).join(", ")}. Only paid orders can be picked.`,
        );
      return {
        title: rows.length === 1 ? `Pick ${rows[0]!.number}` : `Pick ${rows.length} orders`,
        action: "Start picking",
        facts: [],
        table: {
          columns: ["Order", "Customer", "Items"],
          rows: rows.map((o) => [
            o.number,
            o.customer?.name ?? "",
            o.lines.map((l) => `${l.quantity} × ${l.title}`).join(", "),
          ]),
        },
        ...(rows.length === 1 ? { entity: ["order", rows[0]!.id] as [string, string] } : { level: "high" as const }),
      };
    },
    act: async (t, e) => {
      for (const id of e.ids) await orders.step(t.actor, id, orderStep.shape.status.enum.picking, "");
      return {
        text: e.ids.length === 1 ? "Picking has started." : `Picking has started for ${e.ids.length} orders.`,
        href: e.ids.length === 1 ? `/admin/orders/${e.ids[0]}` : "/admin/orders?needs=pack",
        label: e.ids.length === 1 ? "Open order" : "Open orders",
        ...(e.ids.length === 1 ? { entity: ["order", e.ids[0]!] as [string, string] } : {}),
      };
    },
  }),
  changing({
    name: "confirm_packing",
    module: "Orders",
    title: "Confirm that an order is packed",
    about: "Say that every item of an order is picked and packed in one parcel. For several parcels open the order.",
    roles: ["fulfillment"],
    input: z.object({ order: record("Order") }),
    exact: z.object({ id: uuid }),
    prepare: async (t, i) => ({ exact: { id: (await pickOrder(t, i.order)).id } }),
    look: async (t, e) => {
      const o = await reads.order(t.actor, e.id);
      if (!["picking", "packing"].includes(o.status))
        throw invalid(
          o.status === "payment_confirmed" ? `Start picking ${o.number} first.` : `${o.number} is not being packed.`,
        );
      return {
        title: `Pack ${o.number}`,
        action: "Confirm packing",
        facts: [["Customer", o.customer?.name ?? ""]],
        table: {
          columns: ["Item", "Units", "Ready"],
          rows: o.lines.map((l) => [l.title, String(l.quantity), String(l.held ?? 0)]),
        },
        warnings: o.lines.some((l) => (l.held ?? 0) < l.quantity - l.fulfilled)
          ? ["Not every unit is on the shelf."]
          : [],
        entity: ["order", e.id],
      };
    },
    act: async (t, e) => {
      const o = await reads.order(t.actor, e.id);
      if (o.status === "picking") await orders.step(t.actor, e.id, "packing", "");
      const f = await orders.pack(t.actor, e.id, {
        lines: o.lines.map((l) => ({ order_line_id: l.id, quantity: l.held ?? 0 })),
      });
      return {
        text: `${o.number} is packed as ${f.number}. Ship it next.`,
        href: `/admin/orders/${e.id}#parcels`,
        label: "Open order",
        entity: ["order", e.id],
      };
    },
  }),
  changing({
    name: "ship_order",
    module: "Orders",
    title: "Add tracking and ship an order",
    about:
      "Add the carrier and tracking number of a customer's parcel. A packed parcel is marked as shipped, which tells the customer. A parcel that was already shipped gets the corrected number. Ask for carrier and tracking number; never make one up.",
    level: "high",
    roles: ["fulfillment"],
    input: z.object({
      order: record("Order"),
      carrier: z.string().trim().min(1).max(60),
      tracking_number: z.string().trim().min(1).max(100),
      tracking_url: phrase(500),
      shipping_cost: nullish(money).describe("What you paid for the label, in US dollars."),
    }),
    exact: shipping.extend({ order_id: uuid, parcel_id: uuid, shipping_cost_minor: minorOrZero }),
    prepare: async (t, i) => {
      const o = await reads.order(t.actor, (await pickOrder(t, i.order)).id),
        packed = o.parcels.filter((p) => !["shipped", "delivered", "cancelled"].includes(p.status)),
        fit = packed.length ? packed : o.parcels.filter((p) => p.status === "shipped");
      if (!fit.length) throw invalid(`${o.number} has no packed parcel yet. Confirm packing first.`);
      if (fit.length > 1) throw invalid(`${o.number} has ${fit.length} parcels. Open the order and choose one.`);
      return {
        exact: {
          order_id: o.id,
          parcel_id: fit[0]!.id,
          carrier: i.carrier,
          tracking_number: i.tracking_number,
          tracking_url: i.tracking_url ?? "",
          shipping_cost_minor: i.shipping_cost === undefined ? 0 : cents(i.shipping_cost),
        },
      };
    },
    look: async (t, e) => {
      const o = await reads.order(t.actor, e.order_id),
        p = o.parcels.find((x) => x.id === e.parcel_id)!,
        again = p.status === "shipped";
      return {
        title: again ? `Correct tracking of ${o.number}` : `Ship ${o.number}`,
        action: again ? "Save tracking" : "Ship order",
        facts: [
          ["Customer", o.customer?.name ?? ""],
          ["Items", (p.lines ?? []).map((l) => `${l.quantity} × ${l.title}`).join(", ")],
          ["Carrier", e.carrier],
          ["Tracking number", e.tracking_number],
          ...(again ? [] : [["Label cost", usd(e.shipping_cost_minor)] as [string, string]]),
        ],
        warnings: again
          ? []
          : [
              "The customer is told that the parcel is on its way.",
              "The units leave your stock. This cannot be undone here.",
            ],
        fields: [
          { name: "carrier", label: "Carrier", value: e.carrier, required: true },
          { name: "tracking_number", label: "Tracking number", value: e.tracking_number, required: true },
          ...(again
            ? []
            : [
                {
                  name: "shipping_cost_minor",
                  label: "Label cost",
                  type: "money" as const,
                  value: e.shipping_cost_minor,
                },
              ]),
        ],
        version: p.status,
        entity: ["order", e.order_id],
      };
    },
    act: async (t, { order_id, parcel_id, ...e }) => {
      const o = await reads.order(t.actor, order_id),
        again = o.parcels.find((x) => x.id === parcel_id)?.status === "shipped",
        { shipping_cost_minor: _c, ...only } = e;
      if (again) await orders.correctTracking(t.actor, parcel_id, only);
      else await orders.ship(t.actor, parcel_id, e);
      return {
        text: again
          ? "The tracking number is corrected."
          : `${o.number} is shipped with ${e.carrier} ${e.tracking_number}.`,
        href: `/admin/orders/${order_id}#parcels`,
        label: "Open order",
        entity: ["order", order_id],
      };
    },
  }),
  changing({
    name: "confirm_delivery",
    module: "Orders",
    title: "Record that a customer's parcel arrived",
    about:
      "Write down that the shipped parcel of an order arrived. Only when the person says the carrier shows it as delivered.",
    roles: ["fulfillment"],
    input: z.object({ order: record("Order") }),
    exact: z.object({ order_id: uuid, parcel_id: uuid }),
    prepare: async (t, i) => {
      const o = await reads.order(t.actor, (await pickOrder(t, i.order)).id),
        out = o.parcels.filter((p) => p.status === "shipped");
      if (out.length !== 1)
        throw invalid(
          out.length
            ? `${o.number} has ${out.length} parcels on the way. Open the order and choose one.`
            : `${o.number} has no parcel on the way.`,
        );
      return { exact: { order_id: o.id, parcel_id: out[0]!.id } };
    },
    look: async (t, e) => {
      const o = await reads.order(t.actor, e.order_id),
        p = o.parcels.find((x) => x.id === e.parcel_id)!;
      return {
        title: `${o.number} arrived`,
        action: "Record delivery",
        facts: [
          ["Customer", o.customer?.name ?? ""],
          ["Parcel", `${p.number}, ${p.carrier} ${p.tracking_number}`],
        ],
        warnings: ["Check the carrier's page first. This is your word that it arrived."],
        version: p.status,
        entity: ["order", e.order_id],
      };
    },
    act: async (t, e) => {
      await orders.deliver(t.actor, e.parcel_id);
      return {
        text: "The delivery is recorded.",
        href: `/admin/orders/${e.order_id}`,
        label: "Open order",
        entity: ["order", e.order_id],
      };
    },
  }),
  changing({
    name: "answer_return",
    module: "Returns",
    title: "Answer a return, or record that it came back",
    about:
      "Approve or reject a customer's return request, or say that the goods came back (received). Checking the goods is done on the order.",
    roles: ["sales", "fulfillment", "warehouse"],
    input: z.object({ return: record("Return"), answer: z.enum(["approved", "rejected", "received"]) }),
    exact: returnMove.extend({ id: uuid }),
    prepare: async (t, i) => ({ exact: { id: (await pickReturn(t, i.return)).id, status: i.answer } }),
    look: async (t, e) => {
      const r = await pickReturn(t, e.id),
        word = await statusWord(t, "customer_return");
      return {
        title: `Return ${r.number}`,
        action: { approved: "Approve return", rejected: "Reject return", received: "Record arrival" }[
          e.status as "approved"
        ],
        facts: [
          ["Order", r.order_number],
          ["Items", (r.lines ?? []).map((l) => `${l.quantity} × ${l.title}`).join(", ")],
          ["Reason", r.reason],
          ["Status", `${word(r.status)}, then ${word(e.status)}`],
        ],
        entity: ["order", r.order_id],
        ...(e.status === "rejected" ? { level: "high" as const } : {}),
      };
    },
    act: async (t, e) => {
      const r = await pickReturn(t, e.id);
      await orders.moveReturn(t.actor, e.id, e.status);
      return {
        text: `Return ${r.number} is ${e.status}.`,
        href: `/admin/orders/${r.order_id}#returns`,
        label: "Open return",
        entity: ["order", r.order_id],
      };
    },
  }),
  changing({
    name: "prepare_refund",
    module: "Returns",
    title: "Refund a customer",
    about:
      "Prepare a refund of an order. The payment company sends the money after the person confirms. Ask for amount and reason. Without an amount it is everything still paid.",
    level: "high",
    roles: ["sales", "finance"],
    input: z.object({
      order: record("Order"),
      amount: nullish(money),
      reason: z.string().trim().min(1).max(500),
      return: nullish(record("Return")),
    }),
    exact: refund.omit({ idempotency_key: true }).extend({ order_id: uuid }),
    prepare: async (t, i) => {
      const o = await reads.order(t.actor, (await pickOrder(t, i.order)).id);
      return {
        exact: {
          order_id: o.id,
          amount_minor: i.amount === undefined ? o.paid_minor - o.refunded_minor : cents(i.amount),
          reason: i.reason,
          return_id: i.return ? (await pickReturn(t, i.return)).id : null,
        },
      };
    },
    look: async (t, e) => {
      const o = await reads.order(t.actor, e.order_id),
        pending = o.refunds
          .filter((r) => ["requested", "processing"].includes(r.status))
          .reduce((n, r) => n + r.amount_minor, 0),
        left = o.paid_minor - o.refunded_minor - pending;
      if (e.amount_minor > left)
        throw invalid(
          left > 0
            ? `Only ${usd(left)} of ${o.number} can still be refunded.`
            : `Nothing of ${o.number} is left to refund.`,
        );
      return {
        title: `Refund ${o.number}`,
        action: `Refund ${usd(e.amount_minor)}`,
        facts: [
          ["Customer", o.customer?.name ?? ""],
          ["Paid", usd(o.paid_minor)],
          ["Refund", usd(e.amount_minor)],
          ["Left after it", usd(left - e.amount_minor)],
          ["Why", e.reason],
        ],
        warnings: ["The money goes back to the customer. This cannot be undone."],
        fields: [
          { name: "amount_minor", label: "Refund", type: "money", value: e.amount_minor, required: true },
          { name: "reason", label: "Why", value: e.reason, required: true, full: true },
        ],
        entity: ["order", e.order_id],
      };
    },
    act: async (t, { order_id, ...e }, id) => {
      const r = await orders.requestRefund(t.actor, order_id, { ...e, idempotency_key: id });
      return {
        text: `Refund ${r.number} is asked for. It counts as done when the payment company confirms it.`,
        href: `/admin/orders/${order_id}#payments`,
        label: "Open order",
        entity: ["order", order_id],
      };
    },
  }),
];
const doing = [...catalog, ...stock, ...selling];
export default doing;
