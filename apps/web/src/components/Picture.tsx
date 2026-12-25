"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Answer } from "@alankara/shared/dto/answers";
import { send } from "@/client/send";
import Upload from "./Upload";

export type Pictures = Answer<"/website">["pictures"];
/** Chooses or uploads a picture for the website. */
export default function Picture({
  value,
  change,
  pictures,
  owner,
  error,
}: {
  value: string;
  change: (v: string) => void;
  pictures: Pictures;
  owner: string;
  error?: string;
}) {
  const [known, setKnown] = useState(pictures),
    [open, setOpen] = useState(false),
    now = known.find((p) => p.path === value);
  async function reload() {
    const r = await send<Answer<"/website">>("GET", "/website");
    if (!r.ok) return;
    const fresh = r.data.pictures.find((p) => !known.some((k) => k.path === p.path));
    setKnown(r.data.pictures);
    if (fresh) {
      change(fresh.path);
      setOpen(false);
    }
  }
  return (
    <div className="stack tight">
      <b>Picture</b>
      {now ? (
        <img src={now.url} alt={now.name} className="wide-shot" />
      ) : (
        <p className="soft">No picture. The line drawing fills the space.</p>
      )}
      <div className="row">
        <button type="button" className="btn plain" aria-expanded={open} onClick={() => setOpen(!open)}>
          {now ? "Replace picture" : "Add a picture"}
        </button>
        {value && (
          <button type="button" className="link" onClick={() => change("")}>
            Use no picture
          </button>
        )}
      </div>
      {open && (
        <div className="group">
          <Upload ownerType="site" ownerId={owner} kinds={[{ value: "photo", label: "Picture" }]} done={reload} />
          {known.length > 0 && (
            <div className="chips" role="group" aria-label="Pictures you uploaded before">
              {known.map((p) => (
                <button
                  key={p.path}
                  type="button"
                  className="shot-pick"
                  aria-pressed={p.path === value}
                  onClick={() => {
                    change(p.path);
                    setOpen(false);
                  }}
                >
                  <img src={p.url} alt={p.name} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
/** The picture of one record. It is saved as soon as it is chosen. */
export function RecordPicture({
  path,
  body,
  value,
  pictures,
  owner,
}: {
  path: string;
  body: object;
  value: string;
  pictures: Pictures;
  owner: string;
}) {
  const [error, setError] = useState(""),
    router = useRouter();
  async function change(image_path: string) {
    const r = await send("PUT", path, { ...body, image_path });
    setError(r.ok ? "" : r.message);
    if (r.ok) router.refresh();
  }
  return <Picture value={value} change={(v) => void change(v)} pictures={pictures} owner={owner} error={error} />;
}
