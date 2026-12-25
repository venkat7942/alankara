import "server-only";
import { arrange, BUILT_IN, type Entity } from "@alankara/shared/utilities/layouts";
import type { Column } from "@/components/ui";
import { api } from "./api";

/** The columns of a list in the order chosen in Configurations. */
export async function columnsOf<T>(entity: Entity, cells: Record<string, Column<T>>): Promise<Column<T>[]> {
  const { layouts } = await api.get("/config/:entity", { entity });
  return arrange(BUILT_IN[entity].list, layouts.find((l) => l.kind === "list")?.config.items)
    .filter((c) => !c.hidden)
    .map((c) => cells[c.key]!);
}
/** The related lists of a record in their chosen order. */
export async function relatedOf<T>(entity: Entity, lists: Record<string, T>): Promise<[string, T][]> {
  const { layouts } = await api.get("/config/:entity", { entity });
  return arrange(BUILT_IN[entity].related, layouts.find((l) => l.kind === "related")?.config.items)
    .filter((x) => !x.hidden && lists[x.key])
    .map((x) => [x.key, lists[x.key]!]);
}
