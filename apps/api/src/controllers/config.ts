import { catalogAnswers as a } from "@alankara/shared/dto/catalog";
import { ENTITIES } from "@alankara/shared/utilities/layouts";
import { route } from "@/middleware/router";
import * as inventory from "@/services/inventory";
import * as config from "@/services/config";
import * as products from "@/services/products";
import * as publishing from "@/services/publishing";
import * as site from "@/services/site";
import { notFound } from "@/utilities/errors";
import * as v from "@/validators/catalog";

const f = { flush: true };
const entity = (value: string) => {
  const found = ENTITIES.find((e) => e === value);
  if (!found) throw notFound("That kind of record");
  return found;
};
const list = [
  route(
    "GET",
    "/config/statuses",
    "staff",
    "Status words and colors, with every status that exists.",
    null,
    (c) => config.statusWords(c.actor),
    { response: a["/config/statuses"] },
  ),
  route(
    "GET",
    "/config/:entity",
    "staff",
    "Fields, choices and layouts of products, suppliers, purchase_orders or shipments.",
    null,
    (c) => config.configuration(c.actor, entity(c.params.entity!)),
    { response: a["/config/:entity"] },
  ),
  route("POST", "/config/fields", ["admin"], "Add a field.", v.field, (c) => config.saveField(c.actor, null, c.body)),
  route("PUT", "/config/fields/:id", ["admin"], "Change a field. Its key never changes.", v.field, (c) =>
    config.saveField(c.actor, c.params.id!, c.body),
  ),
  route("POST", "/config/fields/order", ["admin"], "Put fields in this order.", v.ids, (c) =>
    config.putInOrder(c.actor, "fields", c.body.ids),
  ),
  route("POST", "/config/fields/:id/choices", ["admin"], "Add a choice.", v.choice, (c) =>
    config.saveChoice(c.actor, c.params.id!, null, c.body),
  ),
  route(
    "PUT",
    "/config/fields/:id/choices/:choice_id",
    ["admin"],
    "Rename a choice, or switch it off.",
    v.choice,
    (c) => config.saveChoice(c.actor, c.params.id!, c.params.choice_id!, c.body),
  ),
  route("POST", "/config/choices/order", ["admin"], "Put choices in this order.", v.ids, (c) =>
    config.putInOrder(c.actor, "field_choices", c.body.ids),
  ),
  route("PUT", "/config/layouts", ["admin"], "Arrange a form, a list or the related lists.", v.layout, (c) =>
    config.saveLayout(c.actor, c.body),
  ),
  route("PUT", "/config/status-labels", ["admin"], "Give a status your own word and color.", v.statusLabel, (c) =>
    config.saveStatusLabel(c.actor, c.body),
  ),

  route(
    "GET",
    "/categories",
    "staff",
    "All categories with their number of products.",
    null,
    (c) => config.categories(c.actor),
    { response: a["/categories"] },
  ),
  route("POST", "/categories", ["sales"], "Add a category.", v.category, (c) =>
    config.saveCategory(c.actor, null, c.body),
  ),
  route("PUT", "/categories/:id", ["sales"], "Change a category.", v.category, (c) =>
    config.saveCategory(c.actor, c.params.id!, c.body),
  ),
  route("POST", "/categories/order", ["admin"], "Put categories in this order.", v.ids, (c) =>
    config.putInOrder(c.actor, "categories", c.body.ids),
  ),
  route("GET", "/collections", "staff", "All collections.", null, (c) => config.collections(c.actor), {
    response: a["/collections"],
  }),
  route(
    "GET",
    "/collections/:id",
    "staff",
    "One collection with its products.",
    null,
    (c) => config.collection(c.actor, c.params.id!),
    { response: a["/collections/:id"] },
  ),
  route("POST", "/collections", ["sales"], "Add a collection.", v.collection, (c) =>
    config.saveCollection(c.actor, null, c.body),
  ),
  route("PUT", "/collections/:id", ["sales"], "Change a collection.", v.collection, (c) =>
    config.saveCollection(c.actor, c.params.id!, c.body),
  ),
  route("POST", "/collections/order", ["admin"], "Put collections in this order.", v.ids, (c) =>
    config.putInOrder(c.actor, "collections", c.body.ids),
  ),

  route(
    "POST",
    "/products/drafts",
    ["sales", "procurement"],
    "Start a product draft. A name is enough.",
    v.newProduct,
    (c) => products.create(c.actor, c.body),
  ),
  route(
    "GET",
    "/products/:id/draft",
    "staff",
    "The draft with its variants, photos, steps and checklist.",
    null,
    (c) => products.editor(c.actor, c.params.id!),
    { response: a["/products/:id/draft"] },
  ),
  route(
    "PUT",
    "/products/:id/draft",
    ["sales", "procurement"],
    "Save any part of the draft. Customers do not see it yet.",
    v.productDraft,
    (c) => products.save(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/products/:id/copies",
    ["sales", "procurement"],
    "Copy a product, without SKU, barcode, stock, orders or published state.",
    v.productCopy,
    (c) => products.duplicate(c.actor, c.params.id!, c.body.name),
  ),
  route(
    "POST",
    "/products/:id/variants/generate",
    ["sales", "procurement"],
    "Make the variants for these options.",
    v.newVariants,
    (c) => products.addVariants(c.actor, c.params.id!, c.body.combinations),
  ),
  route(
    "PUT",
    "/products/:id/variants",
    ["sales", "procurement", "warehouse"],
    "Change several variants at once.",
    v.variantRows,
    (c) => products.saveVariants(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "DELETE",
    "/products/:id/variants/:variant_id",
    ["sales", "procurement"],
    "Remove a variant that nothing refers to.",
    null,
    (c) => products.removeVariant(c.actor, c.params.id!, c.params.variant_id!),
  ),
  route("PUT", "/products/:id/images", ["sales", "procurement"], "Order and describe the photos.", v.images, (c) =>
    products.saveImages(c.actor, c.params.id!, c.body.images),
  ),
  route(
    "POST",
    "/products/:id/opening-stock",
    ["warehouse"],
    "Enter stock from before this app.",
    v.openingStock,
    (c) => inventory.openingStock(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/products/:id/approve-and-publish",
    ["sales"],
    "Approve the draft and show it on the website.",
    v.publishing,
    (c) => publishing.publish(c.actor, c.params.id!, c.body),
    f,
  ),
  route(
    "POST",
    "/products/:id/publish-changes",
    ["sales"],
    "Show the changed draft on the website.",
    v.note,
    (c) => publishing.publish(c.actor, c.params.id!, c.body),
    f,
  ),
  route("POST", "/products/:id/discard-changes", ["sales"], "Go back to the published version.", null, (c) =>
    publishing.restore(c.actor, c.params.id!, "live"),
  ),
  route(
    "GET",
    "/products/:id/versions",
    "staff",
    "Every published version.",
    null,
    (c) => publishing.versions(c.actor, c.params.id!),
    { response: a["/products/:id/versions"] },
  ),
  route(
    "POST",
    "/products/:id/versions/:version/restore",
    ["sales"],
    "Put an earlier version into the draft.",
    null,
    (c) => publishing.restore(c.actor, c.params.id!, Number(c.params.version) || 0),
  ),
  route(
    "POST",
    "/products/:id/unpublish",
    ["sales"],
    "Take the product off the website.",
    v.note,
    (c) => publishing.unpublish(c.actor, c.params.id!, c.body.note),
    f,
  ),
  route(
    "POST",
    "/products/:id/archive",
    ["sales"],
    "Archive the product. Orders and history stay.",
    v.note,
    (c) => publishing.unpublish(c.actor, c.params.id!, c.body.note, true),
    f,
  ),
  route("POST", "/products/:id/unarchive", ["sales"], "Bring an archived product back as a draft.", null, (c) =>
    publishing.unarchive(c.actor, c.params.id!),
  ),
  route(
    "GET",
    "/products/:id/preview",
    "staff",
    "The product page as customers would see it.",
    null,
    (c) => site.preview(c.actor, c.params.id!),
    { response: a["/products/:id/preview"] },
  ),
];
export default list;
