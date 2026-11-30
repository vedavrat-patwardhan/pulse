import { z } from "zod";
import { IMAGE_MEDIA_TYPES, MAX_IMAGES, MAX_MESSAGE_CHARS } from "./domain/constants";

export const chatBodySchema = z
  .object({
    conversationId: z.uuid().optional(),
    message: z.string().max(MAX_MESSAGE_CHARS),
    images: z
      .array(z.object({ mediaType: z.enum(IMAGE_MEDIA_TYPES), dataBase64: z.string().min(1) }))
      .max(MAX_IMAGES)
      .optional(),
  })
  .refine((v) => v.message.trim().length > 0 || (v.images?.length ?? 0) > 0, { message: "Write a message or attach a photo." });
export type ChatBody = z.infer<typeof chatBodySchema>;
