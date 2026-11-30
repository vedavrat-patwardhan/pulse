const PHOTO_EXTS = ["jpg", "png", "webp"] as const;

/** `photos/{userId}/{photoId}.{ext}` for an allowed extension. */
export function buildPhotoPath(userId: string, id: string, ext: (typeof PHOTO_EXTS)[number]): string {
  return `photos/${userId}/${id}.${ext}`;
}

/** True only for the exact path the server would have built for this user and row (never trusts the stored string). */
export function isOwnPhotoPath(userId: string, id: string, storagePath: string): boolean {
  return PHOTO_EXTS.some((ext) => storagePath === buildPhotoPath(userId, id, ext));
}
