import Link from "next/link";
import { ENTITIES, type Entity } from "@alankara/shared/utilities/layouts";
export const KIND_NAMES: Record<Entity, string> = {
  product: "Products",
  supplier: "Suppliers",
  purchase_order: "Purchases",
  shipment: "Shipments",
};
/** Which kind of record is being configured. */
export const entityOf = (v: string): Entity => ENTITIES.find((e) => e === v) ?? "product";
export default function ForWhat({ path, at }: { path: string; at: Entity }) {
  return (
    <nav className="tabs" aria-label="Kind of record">
      {ENTITIES.map((e) => (
        <Link key={e} href={`${path}?for=${e}`} aria-current={e === at ? "page" : undefined}>
          {KIND_NAMES[e]}
        </Link>
      ))}
    </nav>
  );
}
