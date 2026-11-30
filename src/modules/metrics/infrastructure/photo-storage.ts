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
