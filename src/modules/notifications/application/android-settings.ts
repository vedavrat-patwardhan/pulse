import "server-only";
import type { Ctx } from "@/lib/context";
import { listVacations } from "@/modules/vacation/application/vacations";
import { handlesAndroidAlarm } from "../domain/android-reminders";
import { getQuietHours } from "./quiet-hours";
import { listRules } from "./rules";

export async function getAndroidReminderSettings(ctx: Ctx) {
  const [rules, quiet, vacations] = await Promise.all([listRules(ctx), getQuietHours(ctx), listVacations(ctx)]);
  const trips = [...(vacations.current ? [vacations.current] : []), ...vacations.upcoming];
  return {
    owner: ctx.userId,
    zone: ctx.tz,
    quiet,
    vacations: trips.map(({ startDate, endDate }) => ({ startDate, endDate })),
    rules: rules.filter((rule) => rule.enabled).filter(handlesAndroidAlarm).map(({ kind, schedule, respectQuietHours, snoozedUntil }) => ({
      kind: kind === "water" ? "water" : "walk",
      from: schedule.type === "fixed" ? schedule.minute : schedule.fromMinute,
      until: schedule.type === "fixed" ? schedule.minute : schedule.toMinute,
      every: schedule.type === "fixed" ? 1440 : schedule.everyMin,
      days: schedule.weekdays?.length ? schedule.weekdays.reduce((mask, day) => mask | (1 << day), 0) : 127,
      respectQuietHours,
      snoozedUntil: snoozedUntil?.getTime() ?? 0,
    })),
  };
}
