import "@/components/work.css";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { modulesFor } from "@/components/modules";
import Shell from "@/components/Shell";
import { StatusWords } from "@/components/StatusPill";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await staffPage(),
    { labels } = await api.get("/config/statuses");
  return (
    <StatusWords words={labels}>
      <Shell home="/admin" brand="Alankara" who={actor.label} modules={modulesFor(actor.roles)}>
        {children}
      </Shell>
    </StatusWords>
  );
}
