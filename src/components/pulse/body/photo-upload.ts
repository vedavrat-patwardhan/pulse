"use client";

import { uuidv7 } from "uuidv7";
import { confirmPhotoAction, createPhotoUploadAction } from "@/app/(app)/me/body/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { MAX_PHOTO_BYTES, type PHOTO_POSES } from "@/modules/metrics/schemas";

/*
 * PRIVACY: EXIF / GPS stripping happens HERE, in the browser, before anything leaves the device.
 * The picked file is decoded to pixels (createImageBitmap, or an <img> as a fallback) and re-encoded
 * through a <canvas> as a fresh JPEG. A canvas export carries only pixels, so every EXIF, GPS,
 * camera and timestamp tag from the original is dropped. The image is also capped at MAX_EDGE px.
 * Only that re-encoded blob is uploaded, with contentType "image/jpeg" and its own byte size.
 * The storage secret key never reaches the client: the server issues a one-shot signed upload URL.
 */

const MAX_EDGE = 2048;
const QUALITIES = [0.9, 0.8, 0.7];

export type PreparedImage = { blob: Blob; width: number; height: number };

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  try {
    // Applies the file's EXIF orientation to the pixels, so dropping the tag later doesn't rotate the photo.
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("This image format isn't supported. Try a JPEG or PNG photo.");
    }
  }
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Decodes and re-encodes a picked image as a metadata-free JPEG no larger than MAX_EDGE px and 10 MB. */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const img = await decode(file);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn't prepare that photo in this browser.");
    ctx.drawImage(img.source, 0, 0, width, height);
    for (const q of QUALITIES) {
      const blob = await toBlob(canvas, q);
      if (blob && blob.size <= MAX_PHOTO_BYTES) return { blob, width, height };
    }
    throw new Error("That photo is too large even after shrinking. Try another one.");
  } finally {
    img.release();
  }
}

/** Prepare, ask the server for a signed upload URL, upload straight to storage, then confirm. */
export async function uploadProgressPhoto(
  file: File,
  opts: { pose: (typeof PHOTO_POSES)[number]; takenAt: string },
  onStage: (stage: "preparing" | "uploading" | "saving") => void,
): Promise<void> {
  onStage("preparing");
  const { blob, width, height } = await prepareImage(file);

  onStage("uploading");
  const id = uuidv7();
  const created = await createPhotoUploadAction({ id, pose: opts.pose, takenAt: opts.takenAt, contentType: "image/jpeg", bytes: blob.size });
  if (!created.ok) throw new Error(created.error);
  const { bucket, path, token } = created.data;
  const { error } = await createSupabaseBrowserClient().storage.from(bucket).uploadToSignedUrl(path, token, blob, { contentType: "image/jpeg" });
  if (error) throw new Error("The upload didn't finish. Please try again.");

  onStage("saving");
  const confirmed = await confirmPhotoAction({ id, widthPx: width, heightPx: height });
  if (!confirmed.ok) throw new Error(confirmed.error);
}
