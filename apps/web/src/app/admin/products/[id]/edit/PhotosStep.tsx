"use client";
import { useState } from "react";
import { send } from "@/client/send";
import { useConfirm } from "@/components/ConfirmDialog";
import { Pick, Text } from "@/components/inputs";
import Upload from "@/components/Upload";
import type { Part } from "./ProductSteps";

export default function PhotosStep({ draft }: Part) {
  const { data, id, reload } = draft,
    [ask, dialog] = useConfirm(),
    [error, setError] = useState(""),
    [typed, setTyped] = useState<Record<string, string>>({}),
    photos = data.photos;
  async function keep(next: typeof photos) {
    setError("");
    const r = await send("PUT", `/products/${id}/images`, {
      images: next.map((p) => ({
        document_id: p.document_id,
        alt: typed[p.document_id] ?? p.alt,
        variant_id: p.variant_id,
      })),
    });
    if (!r.ok) return setError(r.message);
    await reload();
    setTyped({});
  }
  const move = (i: number, by: number) => {
    const next = [...photos];
    next.splice(i + by, 0, next.splice(i, 1)[0]!);
    void keep(next);
  };
  async function drop(i: number) {
    const p = photos[i]!;
    if (
      !(await ask({
        title: `Delete ${p.filename}?`,
        text: "The original file is deleted.",
        action: "Delete photo",
        keep: "Keep photo",
        danger: true,
      }))
    )
      return;
    const r = await send("DELETE", `/documents/${p.document_id}`);
    if (!r.ok) return setError(r.message);
    await reload();
  }
  return (
    <div className="stack" data-field="photos" tabIndex={-1}>
      <p className="soft">
        The first photo is the main one. Square or upright photos of at least 1200 pixels look best.
      </p>
      <Upload ownerType="product" ownerId={id} kinds={[{ value: "photo", label: "Photos" }]} done={reload} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {photos.length === 0 && <p>No photos yet.</p>}
      <ol className="shots">
        {photos.map((p, i) => (
          <li key={p.document_id}>
            {p.url ? <img src={p.url} alt={p.alt || p.filename} /> : <span className="soft">{p.filename}</span>}
            <div className="stack tight">
              {i === 0 && <span className="pill done">Main photo</span>}
              <Text
                label="What it shows"
                name={`alt.${p.document_id}`}
                value={typed[p.document_id] ?? p.alt}
                change={(v) => setTyped((t) => ({ ...t, [p.document_id]: v }))}
                help="Read aloud to people who cannot see the photo."
              />
              {data.variants.length > 1 && (
                <Pick
                  label="Shows this option"
                  name={`variant.${p.document_id}`}
                  value={p.variant_id ?? ""}
                  empty="All options"
                  options={data.variants.map((v) => ({ value: v.id, label: v.title }))}
                  change={(v) => void keep(photos.map((x) => (x === p ? { ...x, variant_id: v || null } : x)))}
                />
              )}
              <div className="row">
                {typed[p.document_id] !== undefined && typed[p.document_id] !== p.alt && (
                  <button type="button" className="btn" onClick={() => void keep(photos)}>
                    Save words
                  </button>
                )}
                <button type="button" className="link" disabled={i === 0} onClick={() => move(i, -1)}>
                  Move earlier
                </button>
                <button type="button" className="link" disabled={i === photos.length - 1} onClick={() => move(i, 1)}>
                  Move later
                </button>
                <button type="button" className="link error" onClick={() => void drop(i)}>
                  Delete
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {dialog}
    </div>
  );
}
