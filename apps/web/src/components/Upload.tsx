"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { uploadFile } from "@/client/upload";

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
        await uploadFile({ type: ownerType, id: ownerId }, kind, original);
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
