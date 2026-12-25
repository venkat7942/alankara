import Link from "next/link";
import type { Guide } from "@alankara/shared/dto/guide";
import type { ActionProps } from "./ActionForm";
import { words } from "./ui";

type Tone = NonNullable<ActionProps["tone"]>;
/**
 * What's next on a record. The service decides; this shows it. `actions` holds the page's own forms by key, so the
 * button works right here. An action without a form is a link to where it is done.
 */
export default function GuidePanel({
  guide: g,
  actions = {},
}: {
  guide: Guide;
  actions?: Record<string, (tone: Tone) => React.ReactNode>;
}) {
  const main = g.recommendedAction,
    show = (a: NonNullable<typeof main>, tone: Tone) =>
      actions[a.key]?.(tone) ??
      (/^(\/api\/|\/products\/)/.test(a.href) ? (
        <a className={`btn ${tone}`} href={a.href} target="_blank" rel="noopener">
          {a.label}
        </a>
      ) : (
        <Link className={`btn ${tone}`} href={a.href}>
          {a.label}
        </Link>
      ));
  return (
    <section className="next" aria-labelledby="next">
      <h2 id="next">What&apos;s next</h2>
      {main ? (
        <>
          <p className="title">{main.label}</p>
          <p>{main.reason}</p>
        </>
      ) : (
        <p>{g.note}</p>
      )}
      {g.blockingIssues.map((x) => (
        <p key={x.message} className="error">
          {x.message}{" "}
          {x.href.includes("#") || !x.href.endsWith(g.recordId) ? <Link href={x.href}>Go there</Link> : null}
        </p>
      ))}
      {(main || g.secondaryActions.length > 0) && (
        <div className="row">
          {main && <div key={main.key}>{show(main, "main")}</div>}
          {g.secondaryActions.map((a) => (
            <div key={a.key}>{show(a, "plain")}</div>
          ))}
        </div>
      )}
      {main && g.pendingActivities.length > 0 && (
        <p className="soft small">Still to come: {g.pendingActivities.map((a) => words(a).toLowerCase()).join(", ")}</p>
      )}
    </section>
  );
}
