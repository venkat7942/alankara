import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { Head, time } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Website" };
const STATE = {
  published: ["Published", "done"],
  edited: ["Changes not published", "wait"],
  not_published: ["Not published yet", "wait"],
  empty: ["Empty, not shown", ""],
} as const;
const ABOUT: Record<string, string> = {
  home: "Banners, categories, collections and texts, in your order.",
  announcement: "The line at the very top. It can start and end by itself.",
  navigation: "The links next to your name.",
  footer: "Text, links and social pages at the bottom.",
  filters: "Which filters customers see, and their order.",
};
export default async function Website() {
  const actor = await staffPage(),
    may = actor.roles.some((r) => r === "admin" || r === "sales"),
    { parts } = await api.get("/website"),
    open = parts.filter((p) => p.state === "edited" || p.state === "not_published"),
    rows = (pages: boolean) => (
      <ul className="checks">
        {parts
          .filter((p) => (p.kind === "page") === pages)
          .map((p) => (
            <li key={p.key}>
              <div>
                <Link href={`/admin/website/${p.key}`}>
                  <b>{p.title}</b>
                </Link>{" "}
                <span className={`pill ${STATE[p.state][1]}`}>{STATE[p.state][0]}</span>
                <p className="soft">
                  {ABOUT[p.key]} {p.published_at && `Published ${time(p.published_at)}, version ${p.version}.`}
                </p>
              </div>
              <Link className="btn plain" href={`/admin/website/${p.key}`}>
                Edit<span className="unseen"> {p.title}</span>
              </Link>
            </li>
          ))}
      </ul>
    );
  return (
    <div className="stack wide">
      <Head title="Website">
        <Link className="btn plain" href="/admin/website/preview">
          Preview
        </Link>
        <Link className="btn plain" href="/" target="_blank">
          Open the website
        </Link>
      </Head>
      <p>
        {open.length
          ? `Customers do not see your changes in ${open.map((p) => p.title).join(", ")} yet.`
          : "Everything here is published."}
      </p>
      {may && open.length > 0 && (
        <div>
          <ActionForm
            path="/website/publish"
            label="Publish all changes"
            tone="main"
            body={{ keys: open.map((p) => p.key), note: "" }}
            confirm={{
              title: "Publish all changes?",
              text: `Customers see them at once: ${open.map((p) => p.title).join(", ")}.`,
              action: "Publish changes",
              keep: "Not yet",
            }}
          />
        </div>
      )}
      <section>
        <h2>Layout</h2>
        {rows(false)}
      </section>
      <section>
        <h2>Pages and policies</h2>
        {rows(true)}
      </section>
      <section>
        <h2>Goods on the website</h2>
        <ul className="checks">
          {(
            [
              [
                "/admin/products?website=published",
                "Products",
                "What is on sale. Mark a product as featured in its Website step.",
              ],
              ["/admin/categories", "Categories", "Names, order and pictures. A featured category stands first."],
              ["/admin/collections", "Collections", "Groups such as New arrivals, chosen by you or by a rule."],
              [
                "/admin/settings/rules#inventory",
                "Stock on the website",
                "When it says that stock is low, and whether sold-out products stay.",
              ],
            ] as const
          ).map(([href, name, text]) => (
            <li key={href}>
              <div>
                <Link href={href}>
                  <b>{name}</b>
                </Link>
                <p className="soft">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
