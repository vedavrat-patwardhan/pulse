export const MAX_EDGE = 1568;
export const JPEG_QUALITY = 0.85;

/** Size that fits `max` on the long edge, never enlarging. */
export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type PreparedImage = { mediaType: "image/jpeg"; dataBase64: string; bytes: number; previewUrl: string; name: string };

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * Resizes to at most 1568 px on the long edge and re-encodes as JPEG (q 0.85) on a canvas. The re-encode drops
 * EXIF (location, camera) because only pixels are drawn. Honours the photo's orientation.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("no canvas");
    g.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new Error("encode failed");
    return {
      mediaType: "image/jpeg",
      dataBase64: toBase64(await blob.arrayBuffer()),
      bytes: blob.size,
      previewUrl: URL.createObjectURL(blob),
      name: file.name || "photo.jpg",
    };
  } finally {
    bitmap.close();
  }
}
