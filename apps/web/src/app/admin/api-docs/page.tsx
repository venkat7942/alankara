import ApiDocs from "@/components/ApiDocs";
import { Head } from "@/components/ui";
import { staffPage } from "@/client/session";
export const metadata = { title: "API reference" };
export default async function Page() {
  await staffPage();
  return (
    <div className="stack wide">
      <Head title="API reference" back={["/admin/api-clients", "API clients"]}>
        <a className="btn plain" href="/api/v1/openapi.json" download="alankara-openapi.json">
          Download OpenAPI file
        </a>
      </Head>
      <ApiDocs />
    </div>
  );
}
