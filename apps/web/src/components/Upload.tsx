"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Shrinks photos before sending, so a phone picture does not take minutes to upload. */
async function prepare(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1_500_000) return file;
  try {
    const b = await createImageBitmap(file),
      k = Math.min(1, 2000 / Math.max(b.width, b.height)),
      c = document.createElement("canvas");
    c.width = Math.round(b.width * k);
    c.height = Math.round(b.height * k);
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(b, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
export default function Upload({
  ownerType,
  ownerId,
  kinds,
  done,
}: {
  ownerType: string;
  ownerId: string;
  kinds: { value: string; label: string }[];
  /** Called after the files arrived, by screens that load their own data. */
  done?: () => unknown;
}) {
  const router = useRouter();
  const [kind, setKind] = useState(kinds[0]!.value),
    [status, setStatus] = useState(""),
    [failed, setFailed] = useState<string[]>([]);
  async function send(files: FileList | null) {
    const all = [...(files ?? [])],
      problems: string[] = [];
    if (!all.length) return;
    setFailed([]);
    for (const [i, original] of all.entries()) {
      setStatus(`Uploading ${original.name}${all.length > 1 ? `, ${i + 1} of ${all.length}` : ""}`);
      try {
        const file = await prepare(original);
        const start = await fetch("/api/v1/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            owner_type: ownerType,
            owner_id: ownerId,
            kind,
            filename: file.name,
            mime: file.type,
            size_bytes: file.size,
          }),
        });
        const info = await start.json();
        if (!start.ok) throw new Error(info.error?.message);
        const form = new FormData();
        form.append("cacheControl", "3600");
        form.append("", file);
        const put = await fetch(info.data.upload.url, { method: "PUT", body: form });
        if (!put.ok) throw new Error("The file did not reach storage. Try again.");
        const end = await fetch(`/api/v1/documents/${info.data.document_id}/complete`, { method: "POST" });
        if (!end.ok) throw new Error((await end.json()).error?.message);
      } catch (e) {
        problems.push(`${original.name}: ${(e as Error).message || "The upload failed. Try again."}`);
        setFailed([...problems]);
      }
    }
    setStatus("");
    if (done) await done();
    else router.refresh();
  }
  return (
    <div className="stack tight">
      <div className="fields">
        {kinds.length > 1 && (
          <label className="field">
            Document type
            <select value={kind} disabled={status !== ""} onChange={(e) => setKind(e.target.value)}>
              {kinds.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          {kinds.length > 1 ? "File" : `Add ${kinds[0]!.label.toLowerCase()}`}
          <input
            type="file"
            multiple
            disabled={status !== ""}
            accept={
              kind === "photo"
                ? "image/jpeg,image/png,image/webp"
                : ".pdf,.jpg,.jpeg,.png,.webp,.csv,.xlsx,.docx,.mp4,.mov"
            }
            onChange={(e) => {
              send(e.target.files);
              e.target.value = "";
            }}
          />
          <small>Up to 25 MB each.</small>
        </label>
      </div>
      {status && <p role="status">{status}</p>}
      {failed.length > 0 && (
        <div className="error" role="alert">
          {failed.length === 1 ? "1 file was not uploaded:" : `${failed.length} files were not uploaded:`}
          <ul className="log">
            {failed.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
