"use client";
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
/** One file into private storage. Throws with words a person can act on. Gives the id of the document. */
export async function uploadFile(owner: { type: string; id: string }, kind: string, original: File): Promise<string> {
  const file = await prepare(original);
  const start = await fetch("/api/v1/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      owner_type: owner.type,
      owner_id: owner.id,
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
  return info.data.document_id;
}
