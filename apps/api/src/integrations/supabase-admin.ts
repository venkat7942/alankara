import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/config/env";
import { AppError, conflict, invalid } from "@/utilities/errors";

let client: SupabaseClient | undefined;
const admin = () =>
  (client ??= createClient(env().NEXT_PUBLIC_SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }));
const unavailable = (what: string) =>
  new AppError(502, "provider", `${what} is not available right now. Try again in a minute.`);

/** Creates a login for an address that was already proven by an emailed link. */
export async function createLogin(email: string, password?: string): Promise<string> {
  const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    if (error.code === "email_exists") throw conflict("This email already has a login. Sign in instead.");
    if (error.code === "weak_password") throw invalid(error.message);
    throw unavailable("Sign-up");
  }
  return data.user.id;
}
/** A user that only exists so that an API key can have roles. It has no password and may never sign in. */
export async function createHiddenLogin(email: string): Promise<string> {
  const { data, error } = await admin().auth.admin.createUser({ email, email_confirm: true, ban_duration: "876000h" });
  if (error) throw unavailable("Sign-in");
  return data.user.id;
}
export async function removeLogin(userId: string) {
  await admin().auth.admin.deleteUser(userId);
}
/** The person a sign-in token belongs to, or null when it is false or has run out. */
export async function tokenOwner(token: string): Promise<{ id: string; email: string } | null> {
  const { data, error } = await admin().auth.getClaims(token);
  if (error || !data?.claims.sub) return null;
  return { id: data.claims.sub, email: String(data.claims.email ?? "") };
}
/** A one-time token for our own "choose a password" page. */
export async function passwordToken(email: string): Promise<string | null> {
  const { data, error } = await admin().auth.admin.generateLink({ type: "recovery", email });
  if (error) {
    if (error.status === 404 || error.code === "user_not_found") return null;
    throw unavailable("Sign-in");
  }
  return data.properties.hashed_token;
}
const files = () => admin().storage.from("documents");
export async function uploadUrl(path: string): Promise<{ path: string; token: string; url: string }> {
  const { data, error } = await files().createSignedUploadUrl(path);
  if (error) throw unavailable("File storage");
  return { path: data.path, token: data.token, url: data.signedUrl };
}
export async function stored(path: string): Promise<{ size: number; mime: string } | null> {
  const { data, error } = await files().info(path);
  if (error || !data) return null;
  return { size: data.size ?? 0, mime: data.contentType ?? "" };
}
export async function downloadUrls(paths: string[], seconds = 600): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await files().createSignedUrls(paths, seconds);
  if (error) return {};
  return Object.fromEntries(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl as string]));
}
export async function removeFile(path: string) {
  await files().remove([path]);
}
/** Puts a file the server made itself into private storage. */
export async function putFile(path: string, body: Buffer, mime: string): Promise<void> {
  const { error } = await files().upload(path, body, { contentType: mime, upsert: true });
  if (error) throw unavailable("File storage");
}
export async function removeFiles(paths: string[]) {
  if (paths.length) await files().remove(paths);
}
/** The bytes of a private file, for making smaller public copies on the server. */
export async function readFile(path: string): Promise<Buffer | null> {
  const { data, error } = await files().download(path);
  return error || !data ? null : Buffer.from(await data.arrayBuffer());
}
const media = () => admin().storage.from("media");
/** Puts a public copy of a photo where the website can load it. */
export async function putPublic(path: string, body: Buffer): Promise<void> {
  const { error } = await media().upload(path, body, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: true,
  });
  if (error) throw unavailable("File storage");
}
export async function removePublic(paths: string[]) {
  if (paths.length) await media().remove(paths);
}
export const publicUrl = (path: string) =>
  path ? `${env().NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/media/${path}` : "";
/** A second, independent copy of a private file. */
export async function copyFile(from: string, to: string, mime: string): Promise<boolean> {
  const body = await readFile(from);
  if (!body) return false;
  const { error } = await files().upload(to, body, { contentType: mime });
  return !error;
}
