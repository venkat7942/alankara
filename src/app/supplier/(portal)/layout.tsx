import Shell from "@/components/Shell";
import { supplierPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const actor = await supplierPage(),
    s = await read(actor, (tx) => base.find(tx, "suppliers", { id: actor.supplierId }));
  return (
    <Shell
      home="/supplier"
      brand="Alankara suppliers"
      who={s?.name ?? actor.email}
      links={[
        ["/supplier", "Home"],
        ["/supplier/products", "Your products"],
        ["/supplier/requests", "Requests for quotes"],
        ["/supplier/purchase-orders", "Purchase orders"],
        ["/supplier/shipments", "Shipments"],
        ["/supplier/bills", "Your invoices"],
        ["/supplier/payments", "Payments"],
        ["/supplier/profile", "Business profile"],
      ]}
    >
      {children}
    </Shell>
  );
}
