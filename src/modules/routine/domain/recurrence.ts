import { z } from "zod";
import { isLocalDate, localDateSchema, weekdayOf } from "@/lib/local-date";

export const recurrenceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({
    type: z.literal("weekly"),
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  }),
  z.object({
    type: z.literal("dates"),
    dates: z.array(localDateSchema).min(1).max(366),
  }),
]);

export type Recurrence = z.infer<typeof recurrenceSchema>;

/** Parses stored JSON; returns null when it is malformed so a bad row never matches. */
export function parseRecurrence(value: unknown): Recurrence | null {
  const parsed = recurrenceSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function matchesDate(recurrence: Recurrence, localDate: string): boolean {
  if (!isLocalDate(localDate)) return false;
  switch (recurrence.type) {
    case "daily":
      return true;
    case "weekly":
      return recurrence.days.includes(weekdayOf(localDate));
    case "dates":
      return recurrence.dates.includes(localDate);
  }
}

const SPECIFICITY: Record<Recurrence["type"], number> = { daily: 1, weekly: 2, dates: 3 };

export type ResolvableTemplate = {
  active: boolean;
  deletedAt?: Date | null;
  recurrence: unknown;
  priority: number;
  updatedAt: Date;
};

/**
 * The template that applies to `localDate`: active, not deleted, recurrence matches.
 * Highest `priority` wins; ties go to the more specific recurrence (dates > weekly > daily),
 * then to the most recently updated template.
 */
export function resolveTemplate<T extends ResolvableTemplate>(
  templates: readonly T[],
  localDate: string,
): T | null {
  let best: { t: T; specificity: number } | null = null;
  for (const t of templates) {
    if (!t.active || t.deletedAt) continue;
    const rec = parseRecurrence(t.recurrence);
    if (!rec || !matchesDate(rec, localDate)) continue;
    const specificity = SPECIFICITY[rec.type];
    if (
      !best ||
      t.priority > best.t.priority ||
      (t.priority === best.t.priority &&
        (specificity > best.specificity ||
          (specificity === best.specificity && t.updatedAt.getTime() > best.t.updatedAt.getTime())))
    ) {
      best = { t, specificity };
    }
  }
  return best?.t ?? null;
}
