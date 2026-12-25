import Shell from "@/components/Shell";
import { api } from "@/client/api";
import { supplierPage } from "@/client/session";
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const actor = await supplierPage(),
    s = await api.get("/supplier/home");
  return (
    <Shell
      home="/supplier"
      brand="Alankara suppliers"
      who={s.name || actor.email}
      modules={[
        ["/supplier", "Home"],
        ["/supplier/products", "Your products"],
        ["/supplier/requests", "Requests for quotes"],
        ["/supplier/purchase-orders", "Purchase orders"],
        ["/supplier/shipments", "Shipments"],
        ["/supplier/bills", "Your invoices"],
        ["/supplier/payments", "Payments"],
        ["/supplier/profile", "Business profile"],
      ].map(([href, label]) => ({ label: label!, icon: "", tabs: [{ href: href!, label: label! }] }))}
    >
      {children}
    </Shell>
  );
}
