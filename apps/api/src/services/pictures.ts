import sharp from "sharp";
import { putPublic, readFile } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import type { Tx } from "@/repositories/db";
import { conflict } from "@/utilities/errors";

/** Widths of the public copies. The website picks the smallest one that is sharp enough. */
export const SIZES = [480, 960, 1600] as const;
export const copies = (path: string) => SIZES.map((w) => `${path}-${w}.webp`);

/** Smaller public copies, turned upright and without the camera's hidden data. The original stays private. */
export async function publicCopy(from: { path: string; filename: string }, to: string) {
  const original = await readFile(from.path);
  if (!original) throw conflict(`The photo ${from.filename} could not be read. Upload it again.`);
  let size = { width: 0, height: 0 };
  for (const [n, name] of copies(to).entries()) {
    const out = await sharp(original)
      .rotate()
      .resize({ width: SIZES[n], withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true })
      .catch(() => {
        throw conflict(`The photo ${from.filename} is not a picture this app can read. Use JPG, PNG or WebP.`);
      });
    await putPublic(name, out.data);
    size = { width: out.info.width, height: out.info.height };
  }
  return size;
}
/** Pictures of the website itself are named after their document: site/<document id>. */
export const siteDocuments = async (tx: Tx, paths: string[]) => {
  const ids = [...new Set(paths.filter(Boolean).map((p) => p.slice("site/".length)))],
    rows = await Promise.all(ids.map((id) => base.find(tx, "documents", { id, owner_type: "site", uploaded: true })));
  if (rows.some((r) => !r)) throw conflict("A picture is missing. Choose it again.");
  return rows.map((r) => r!);
};
export const showPictures = async (docs: { id: string; path: string; filename: string }[]) => {
  for (const d of docs) await publicCopy(d, `site/${d.id}`);
};
