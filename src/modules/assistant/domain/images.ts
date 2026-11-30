import { IMAGE_MEDIA_TYPES, MAX_IMAGES, MAX_IMAGE_BYTES, type ImageMediaType } from "./constants";

// Validation of photos sent with a chat message (base64 in the JSON body).

export type ImageInput = { mediaType: string; dataBase64: string };
export type ValidImage = { mediaType: ImageMediaType; bytes: Buffer };

export class ImageError extends Error {
  readonly code = "INVALID_IMAGE" as const;
  constructor(message: string) {
    super(message);
    this.name = "ImageError";
  }
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Decoded size without decoding: 3 bytes per 4 characters, less the padding. */
export function decodedSize(base64: string): number {
  const pad = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - pad;
}

/** Checks the file's own signature, so the declared type can't be a lie. */
export function sniffMediaType(bytes: Uint8Array): ImageMediaType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function validateImages(images: readonly ImageInput[] | undefined): ValidImage[] {
  const list = images ?? [];
  if (list.length > MAX_IMAGES) throw new ImageError(`You can attach up to ${MAX_IMAGES} photos.`);
  return list.map((image) => {
    if (!(IMAGE_MEDIA_TYPES as readonly string[]).includes(image.mediaType)) {
      throw new ImageError("Photos must be JPEG, PNG or WebP.");
    }
    const data = image.dataBase64;
    if (data.length === 0 || data.length % 4 !== 0 || !BASE64.test(data)) throw new ImageError("That photo couldn't be read.");
    if (decodedSize(data) > MAX_IMAGE_BYTES) throw new ImageError("That photo is too large (5 MB at most).");
    const bytes = Buffer.from(data, "base64");
    const sniffed = sniffMediaType(bytes);
    if (!sniffed || sniffed !== image.mediaType) throw new ImageError("That photo couldn't be read.");
    return { mediaType: sniffed, bytes };
  });
}
