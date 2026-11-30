import "server-only";
import { db } from "@/lib/db";
import type { Ctx } from "@/lib/context";
import { fromDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getSettings } from "@/modules/profile/application/settings";
import { ageFromBirthDate } from "../onboarding/form-model";
import { TARGET_FIELDS, type TargetValues } from "./me-logic";

export type MeSummary = {
  displayName: string | null;
  age: number | null;
  heightCm: number | null;
  today: string;
  settings: {
    version: number;
    timezone: string;
    lengthUnit: "cm" | "in";
    targets: TargetValues;
  };
};

/** Profile + settings for the Me hub. Every query is scoped to the signed-in user. */
export async function getMeSummary(ctx: Ctx): Promise<MeSummary> {
  const [profile, settings] = await Promise.all([
    db.userProfile.findFirst({
      where: { id: ctx.userId },
      select: { displayName: true, birthDate: true, heightCm: true },
    }),
    getSettings(ctx),
  ]);
  const today = todayIn(ctx.tz);
  const unitPrefs = settings.unitPrefs as { length?: string } | null;
  const targets = Object.fromEntries(TARGET_FIELDS.map((k) => [k, settings[k] ?? null])) as TargetValues;
  return {
    displayName: profile?.displayName ?? null,
    age: profile?.birthDate ? ageFromBirthDate(fromDbDate(profile.birthDate), today) : null,
    heightCm: profile?.heightCm ?? null,
    today,
    settings: {
      version: settings.version,
      timezone: settings.timezone,
      lengthUnit: unitPrefs?.length === "in" ? "in" : "cm",
      targets,
    },
  };
}
