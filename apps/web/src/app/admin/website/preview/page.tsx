import Link from "next/link";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import Frame from "@/components/shop/Frame";
import Home from "@/components/shop/Home";
import Prose from "@/components/shop/Prose";
import Preview from "@/components/Preview";
import { one, type Search } from "@/components/ui";
export const metadata = { title: "Preview" };
export default async function WebsitePreview({ searchParams }: { searchParams: Promise<Search> }) {
  await staffPage();
  const show = one(await searchParams, "show") || "home",
    d = await api.get("/website/preview"),
    page = d.pages.find((p) => p.key === show);
  return (
    <div className="stack">
      <div className="row between">
        <h1>Preview of the website</h1>
        <div className="row">
          <Link className="btn plain" href="/admin/website">
            Back to Website
          </Link>
          <Link className="btn" href={`/admin/website/${page?.key ?? "home"}`}>
            Edit {page ? page.title : "the home page"}
          </Link>
        </div>
      </div>
      <p className="soft">With all of your drafts in place. Only you can see this.</p>
      <Preview base="/admin/website/preview">
        <Frame shop={d.shop}>
          {page ? (
            <div className="s-in s-page">
              <h1>{page.title}</h1>
              {page.body ? <Prose text={page.body} /> : <p>This page has no text yet, so customers cannot open it.</p>}
            </div>
          ) : (
            <Home shop={d.shop} sections={d.sections} />
          )}
        </Frame>
      </Preview>
    </div>
  );
}
