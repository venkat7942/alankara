import * as site from "../site";

/** The ids of every product the website shows for these filters, over all pages. */
export async function searchCatalogPages(query: string): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const r = await site.catalog(site.queryOf(new URLSearchParams(`${query}&page=${page}`)));
    ids.push(...r.products.map((p) => p.id));
    if (page >= r.pages) return ids;
  }
}
