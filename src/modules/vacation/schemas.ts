import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1);
const note = z.string().trim().max(300);

export const startVacationSchema = z.object({
  id: uuid,
  startDate: localDateSchema,
  endDate: localDateSchema,
  note: note.nullish().transform((v) => (v ? v : null)),
});
export type StartVacationInput = z.input<typeof startVacationSchema>;

export const updateVacationSchema = z.object({
  id: uuid,
  baseVersion,
  patch: z
    .object({ startDate: localDateSchema, endDate: localDateSchema, note: note.nullable() })
    .partial()
    .strict(),
});
export type UpdateVacationInput = z.input<typeof updateVacationSchema>;

export const endVacationSchema = z.object({ id: uuid.optional() });
export type EndVacationInput = z.input<typeof endVacationSchema>;

export const deleteVacationSchema = z.object({ id: uuid, baseVersion });
export type DeleteVacationInput = z.input<typeof deleteVacationSchema>;
