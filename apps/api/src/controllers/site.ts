import { siteAnswers as a } from "@alankara/shared/dto/site";
import { z } from "zod";
import { connected } from "@/config/env";
import { route } from "@/middleware/router";
import * as site from "@/services/site";

/** The website. No sign-in, and only published content. */
const list = [
  route(
    "GET",
    "/site/shop",
    "public",
    "Name, menu, announcement, categories and collections of the website.",
    null,
    () => site.shop(connected.ai()),
    { response: a["/site/shop"] },
  ),
  route("GET", "/site/home", "public", "The sections of the home page.", null, () => site.home(), {
    response: a["/site/home"],
  }),
  route(
    "GET",
    "/site/catalog",
    "public",
    "Published products. Filter with q, category, collection, min, max, stock=1, sale=1, sort, page and f.<field>=a,b.",
    null,
    (c) => site.catalog(site.queryOf(c.query)),
    { response: a["/site/catalog"] },
  ),
  route(
    "GET",
    "/site/products/:slug",
    "public",
    "One published product by its web address.",
    null,
    (c) => site.product(c.params.slug!),
    { response: a["/site/products/:slug"] },
  ),
  route(
    "GET",
    "/site/cards",
    "public",
    "Published products by id, separated by commas.",
    null,
    (c) =>
      site.cards(
        (c.query.get("ids") ?? "")
          .split(",")
          .filter((x) => z.uuid().safeParse(x).success)
          .slice(0, 60),
      ),
    { response: a["/site/cards"] },
  ),
  route(
    "GET",
    "/site/pages/:key",
    "public",
    "A published page, such as about or shipping.",
    null,
    (c) => site.page(c.params.key!),
    { response: a["/site/pages/:key"] },
  ),
  route("GET", "/site/sitemap", "public", "Every address for search engines.", null, () => site.sitemap(), {
    response: a["/site/sitemap"],
  }),
];
export default list;
