import Shell from "@/components/Shell";
import { modulesFor } from "@/components/modules";
import { staffPage } from "@/client/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await staffPage();
  return (
    <Shell home="/admin" brand="Alankara" who={actor.label} modules={modulesFor(actor.roles)}>
      {children}
    </Shell>
  );
}
