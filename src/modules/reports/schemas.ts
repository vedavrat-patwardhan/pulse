import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { isMonday, isMonth } from "@/modules/analytics/domain/dates";

export const weeklyReportSchema = z.object({
  weekStart: localDateSchema.refine(isMonday, "A week starts on a Monday"),
});
export type WeeklyReportInput = z.input<typeof weeklyReportSchema>;

export const monthlyReportSchema = z.object({
  month: z.string().refine(isMonth, "Expected a month as YYYY-MM"),
});
export type MonthlyReportInput = z.input<typeof monthlyReportSchema>;
