import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, requireSecretKey } from "@/lib/env";

export const PHOTO_BUCKET = "progress-photos";

/**
 * Service-role storage client. Server only: the secret key never leaves this module and no
 * function here returns it. Each call creates a fresh client (cheap) so nothing is cached.
 */
function bucket() {
  const admin = createClient(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL, requireSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin.storage.from(PHOTO_BUCKET);
}

export async function createSignedUpload(path: string): Promise<{ signedUrl: string; token: string; path: string }> {
  const { data, error } = await bucket().createSignedUploadUrl(path, { upsert: true });
  if (error || !data) throw new Error(`Could not prepare the upload: ${error?.message ?? "unknown error"}`);
  return { signedUrl: data.signedUrl, token: data.token, path: data.path };
}

/** Short-lived read URLs keyed by path. Missing objects are omitted. */
export async function createSignedReadUrls(paths: string[], expiresInSec: number): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await bucket().createSignedUrls(paths, expiresInSec);
  if (error || !data) throw new Error(`Could not load photos: ${error?.message ?? "unknown error"}`);
  const out = new Map<string, string>();
  for (const item of data) if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  return out;
}

export async function objectExists(path: string): Promise<boolean> {
  const { data } = await bucket().exists(path);
  return data === true;
}

export async function removeObject(path: string): Promise<void> {
  const { error } = await bucket().remove([path]);
  if (error) throw new Error(`Could not remove the photo: ${error.message}`);
}

/** Removes every object under `photos/{userId}/` (list + remove, paginated). Used by account deletion. */
export async function removeAllUserPhotos(userId: string): Promise<number> {
  const folder = `photos/${userId}`;
  const b = bucket();
  let removed = 0;
  // Removing shifts the listing, so always re-list from the start until the folder is empty.
  for (let page = 0; page < 1000; page++) {
    const { data, error } = await b.list(folder, { limit: 100, offset: 0 });
    if (error) throw new Error(`Could not list photos: ${error.message}`);
    const names = (data ?? []).filter((o) => o.name && o.id).map((o) => `${folder}/${o.name}`);
    if (names.length === 0) return removed;
    const res = await b.remove(names);
    if (res.error) throw new Error(`Could not remove photos: ${res.error.message}`);
    removed += names.length;
  }
  throw new Error("Too many photos to remove in one pass.");
}
