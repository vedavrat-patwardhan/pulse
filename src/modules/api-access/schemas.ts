import { z } from "zod";
import { isLocalDate, localDateSchema, toDbDate } from "@/lib/local-date";
import { API_SCOPES } from "./domain/scopes";
import { weekStartFromParam } from "./domain/week";

/** Longest range any endpoint accepts. */
export const API_MAX_RANGE_DAYS = 400;
export const MAX_ACTIVE_TOKENS = 10;
export const TOKEN_EXPIRY_CHOICES_DAYS = [30, 90, 365] as const;

// ---- token management (server actions)

export const createTokenSchema = z.object({
  name: z.string().trim().min(1, "Give the token a name.").max(60, "Keep the name under 60 characters."),
  scopes: z
    .array(z.enum(API_SCOPES))
    .min(1, "Pick at least one scope.")
    .transform((s) => [...new Set(s)]),
  /** null = never expires. */
  expiresInDays: z.number().int().min(1).max(365).nullable().default(null),
});
export type CreateTokenInput = z.input<typeof createTokenSchema>;

export const tokenRefSchema = z.object({ id: z.uuid() });
export type TokenRefInput = z.input<typeof tokenRefSchema>;

// ---- read API query strings

const rangeFields = { from: localDateSchema, to: localDateSchema };

function checkRange(v: { from: string; to: string }, ctx: z.RefinementCtx) {
  if (!isLocalDate(v.from) || !isLocalDate(v.to)) return; // already reported by the field schemas
  const days = (toDbDate(v.to).getTime() - toDbDate(v.from).getTime()) / 86_400_000 + 1;
  if (days < 1) ctx.addIssue({ code: "custom", path: ["to"], message: "`to` is before `from`." });
  else if (days > API_MAX_RANGE_DAYS) {
    ctx.addIssue({ code: "custom", path: ["to"], message: `A range can cover at most ${API_MAX_RANGE_DAYS} days.` });
  }
}

export const rangeQuerySchema = z.object(rangeFields).superRefine(checkRange);
export type RangeQuery = z.infer<typeof rangeQuerySchema>;

export const dailyQuerySchema = z.object({ date: localDateSchema });
export type DailyQuery = z.infer<typeof dailyQuerySchema>;

/** Both optional: the series window defaults to the last 90 days. */
export const measurementsQuerySchema = z
  .object({ from: localDateSchema.optional(), to: localDateSchema.optional() })
  .superRefine((v, ctx) => {
    if ((v.from === undefined) !== (v.to === undefined)) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "Give both `from` and `to`, or neither." });
    } else if (v.from !== undefined && v.to !== undefined) checkRange({ from: v.from, to: v.to }, ctx);
  });
export type MeasurementsQuery = z.infer<typeof measurementsQuerySchema>;

export const weekQuerySchema = z.object({
  week: z
    .string()
    .transform((v, ctx) => {
      const monday = weekStartFromParam(v);
      if (!monday) ctx.addIssue({ code: "custom", message: "Expected a date (YYYY-MM-DD) or an ISO week (YYYY-Www)." });
      return monday ?? z.NEVER;
    }),
});
export type WeekQuery = z.infer<typeof weekQuerySchema>;

/** URLSearchParams -> plain object (last value wins). */
export function paramsToObject(params: URLSearchParams): Record<string, string> {
  return Object.fromEntries(params.entries());
}
