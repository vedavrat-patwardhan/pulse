import type { ProgressPhoto } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { fromDbDate, toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { isOwnPhotoPath } from "../domain/photo-path";
import { createSignedReadUrls, createSignedUpload, objectExists, PHOTO_BUCKET, removeObject } from "../infrastructure/photo-storage";
import {
  confirmPhotoSchema,
  createPhotoUploadSchema,
  refSchema,
  type ConfirmPhotoInput,
  type CreatePhotoUploadInput,
  type RefInput,
} from "../schemas";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const PHOTO_URL_TTL_SEC = 60;

/** `photos/{userId}/{photoId}.{ext}`; the server builds it, the client never chooses a path. */
export function photoPath(userId: string, id: string, contentType: string): string {
  return `photos/${userId}/${id}.${EXT[contentType] ?? "jpg"}`;
}

export type PhotoUpload = { id: string; bucket: string; path: string; token: string; signedUrl: string };

/**
 * Step 1 of an upload. Validates type and size, records a pending row (dimensions unset) and
 * returns a signed upload URL scoped to the caller's own folder. A retry with the same id
 * issues a fresh URL; an already-confirmed photo can't be re-uploaded.
 */
export async function createPhotoUpload(ctx: Ctx, raw: CreatePhotoUploadInput): Promise<PhotoUpload> {
  const input = createPhotoUploadSchema.parse(raw);
  const takenAt = input.takenAt ?? new Date();
  const path = photoPath(ctx.userId, input.id, input.contentType);

  const existing = await db.progressPhoto.findFirst({ where: { id: input.id, userId: ctx.userId } });
  if (existing && existing.widthPx !== null && existing.deletedAt === null) {
    throw new InvalidInputError("That photo was already uploaded.");
  }
  const data = { storagePath: path, takenAt, localDate: toDbDate(todayIn(ctx.tz, takenAt)), pose: input.pose, bytes: input.bytes };
  if (existing) {
    await db.progressPhoto.updateMany({
      where: { id: input.id, userId: ctx.userId },
      data: { ...data, widthPx: null, heightPx: null, deletedAt: null },
    });
  } else {
    await db.progressPhoto.create({ data: { id: input.id, userId: ctx.userId, ...data } });
  }
  const signed = await createSignedUpload(path);
  return { id: input.id, bucket: PHOTO_BUCKET, path: signed.path, token: signed.token, signedUrl: signed.signedUrl };
}

export type Photo = {
  id: string;
  takenAt: string;
  localDate: string;
  pose: string;
  widthPx: number | null;
  heightPx: number | null;
  notes: string | null;
  version: number;
};

const toPhoto = (r: ProgressPhoto): Photo => ({
  id: r.id,
  takenAt: r.takenAt.toISOString(),
  localDate: fromDbDate(r.localDate),
  pose: r.pose,
  widthPx: r.widthPx,
  heightPx: r.heightPx,
  notes: r.notes,
  version: r.version,
});

/** Step 2: after the client finished uploading. Verifies the object exists, then activates the row. */
export async function confirmPhoto(ctx: Ctx, raw: ConfirmPhotoInput): Promise<Photo> {
  const input = confirmPhotoSchema.parse(raw);
  const row = await db.progressPhoto.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
  if (!row) throw new NotFoundError("ProgressPhoto");
  if (!isOwnPhotoPath(ctx.userId, row.id, row.storagePath)) throw new NotFoundError("ProgressPhoto");
  if (!(await objectExists(row.storagePath))) throw new InvalidInputError("The upload didn't finish. Please try again.");
  await db.progressPhoto.updateMany({
    where: { id: row.id, userId: ctx.userId },
    data: { widthPx: input.widthPx, heightPx: input.heightPx },
  });
  return toPhoto(await db.progressPhoto.findFirstOrThrow({ where: { id: row.id, userId: ctx.userId } }));
}

export type PhotoWithUrl = Photo & { url: string | null; urlExpiresAt: string };

/** Confirmed photos, newest first, each with a 60-second signed read URL. Only the caller's rows. */
export async function listPhotos(ctx: Ctx): Promise<PhotoWithUrl[]> {
  const rows = (
    await db.progressPhoto.findMany({
      where: { userId: ctx.userId, deletedAt: null, widthPx: { not: null } },
      orderBy: { takenAt: "desc" },
      take: 200,
    })
  ).filter((r) => isOwnPhotoPath(ctx.userId, r.id, r.storagePath)); // never sign a path outside the caller's folder
  const urls = await createSignedReadUrls(rows.map((r) => r.storagePath), PHOTO_URL_TTL_SEC);
  const expires = new Date(Date.now() + PHOTO_URL_TTL_SEC * 1000).toISOString();
  return rows.map((r) => ({ ...toPhoto(r), url: urls.get(r.storagePath) ?? null, urlExpiresAt: expires }));
}

/** Soft-deletes the row and removes the stored object. */
export async function deletePhoto(ctx: Ctx, raw: RefInput): Promise<{ id: string }> {
  const input = refSchema.parse(raw);
  const before = await db.progressPhoto.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
  if (!before) throw new NotFoundError("ProgressPhoto");
  if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
    throw new ConflictError("ProgressPhoto", before.id, before.version);
  }
  await db.$transaction(async (tx) => {
    await tx.progressPhoto.updateMany({ where: { id: before.id, userId: ctx.userId }, data: { deletedAt: new Date(), version: { increment: 1 } } });
    await writeAudit(tx, { userId: ctx.userId, entity: "progress_photo", entityId: before.id, action: "delete", before, actor: "user" });
  });
  if (isOwnPhotoPath(ctx.userId, before.id, before.storagePath)) await removeObject(before.storagePath);
  return { id: input.id };
}
