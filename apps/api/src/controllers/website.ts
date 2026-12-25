import { websiteAnswers as a } from "@alankara/shared/dto/site";
import { route } from "@/middleware/router";
import * as website from "@/services/website";
import { notFound } from "@/utilities/errors";
import { part, publishParts } from "@/validators/website";

const list = [
  route("GET", "/website", "staff", "Every part of the website with its draft.", null, (c) => website.parts(c.actor), {
    response: a["/website"],
  }),
  route(
    "GET",
    "/website/preview",
    "staff",
    "The website with every draft in place.",
    null,
    (c) => website.preview(c.actor),
    {
      response: a["/website/preview"],
    },
  ),
  route("PUT", "/website/:key", ["sales"], "Save the draft of a part. Customers do not see it yet.", part, (c) =>
    website.save(c.actor, c.params.key!, c.body.data),
  ),
  route("POST", "/website/publish", ["sales"], "Publish the drafts of these parts.", publishParts, (c) =>
    website.publish(c.actor, c.body.keys, c.body.note),
  ),
  route(
    "GET",
    "/website/:key/versions",
    "staff",
    "Published versions of a part.",
    null,
    (c) => website.versions(c.actor, c.params.key!),
    { response: a["/website/:key/versions"] },
  ),
  route("POST", "/website/:key/discard-changes", ["sales"], "Put the live version back into the draft.", null, (c) =>
    website.restore(c.actor, c.params.key!, "live"),
  ),
  route(
    "POST",
    "/website/:key/versions/:version/restore",
    ["sales"],
    "Put an earlier version into the draft.",
    null,
    (c) => {
      const version = Number(c.params.version);
      if (!Number.isInteger(version)) throw notFound("That version");
      return website.restore(c.actor, c.params.key!, version);
    },
  ),
];
export default list;
