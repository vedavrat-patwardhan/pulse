import type { OpName } from "@/modules/sync/envelope";

type P = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Plain-words label for a queued change. */
export function describeOp(name: string, payload: P): string {
  switch (name as OpName) {
    case "water.log":
      return num(payload.amountMl) !== null ? `Log ${num(payload.amountMl)} ml of water` : "Log water";
    case "water.undo":
      return "Undo a water log";
    case "food.log": {
      const custom = payload.custom as P | null | undefined;
      return str(custom?.name) ? `Log ${str(custom?.name)}` : `Log food (${str(payload.mealType) ?? "meal"}, ${str(payload.localDate) ?? "today"})`;
    }
    case "food.updateQuantity":
      return num(payload.quantity) !== null ? `Change an amount eaten to ${num(payload.quantity)}` : "Change an amount eaten";
    case "food.delete":
      return "Remove a food entry";
    case "activity.start":
      return "Start an activity";
    case "activity.pause":
      return "Pause an activity";
    case "activity.resume":
      return "Resume an activity";
    case "activity.complete":
    case "activity.completeNow":
      return "Mark an activity as done";
    case "activity.completeAsPlanned":
      return "Mark an activity completed at its scheduled time";
    case "activity.skip":
      return "Skip an activity";
    case "activity.reopen":
      return "Reopen an activity";
    case "set.log": {
      const reps = num(payload.reps);
      const kg = num(payload.weightKg);
      return reps !== null ? `Log a set: ${reps} reps${kg !== null ? ` at ${kg} kg` : ""}` : "Log a set";
    }
    case "set.delete":
      return "Remove a set";
    case "session.start":
      return "Start a workout";
    case "checkIn.save":
      return `Save the check-in for ${str(payload.localDate) ?? "today"}`;
    case "pain.log":
      return `Log pain${str(payload.bodyArea) ? ` (${str(payload.bodyArea)?.replaceAll("_", " ")}` : ""}${num(payload.intensity) !== null ? `, ${num(payload.intensity)}/10` : ""}${str(payload.bodyArea) ? ")" : ""}`;
    case "metric.add":
      return `Add a ${str(payload.type)?.replaceAll("_", " ") ?? "body"} reading${num(payload.value) !== null ? `: ${num(payload.value)} ${str(payload.unit) ?? ""}`.trimEnd() : ""}`;
    case "measurement.add":
      return `Add a ${str(payload.site)?.replaceAll("_", " ") ?? "body"} measurement${num(payload.value) !== null ? `: ${num(payload.value)} ${str(payload.unit) ?? ""}`.trimEnd() : ""}`;
    case "sleep.upsert":
      return `Save sleep for ${str(payload.wakeDate) ?? "last night"}`;
    case "steps.upsert":
      return `Save ${num(payload.steps) ?? ""} steps for ${str(payload.localDate) ?? "today"}`.replace("Save  steps", "Save steps");
    default:
      return "A change";
  }
}

/** What the server currently holds, in plain words (for the "Saved version" side of a conflict). */
export function describeSnapshot(entity: string, s: P): string {
  if (Object.keys(s).length === 0) return "The saved version is no longer available.";
  switch (entity) {
    case "PlannedActivity":
      return `“${str(s.title) ?? "Activity"}” is ${(str(s.status) ?? "saved").replaceAll("_", " ")}.`;
    case "MealEntry":
      return `${str(s.customName) ?? "Food entry"}: ${num(s.quantity) ?? "?"} ${str(s.unit) ?? ""}.`.replace(" .", ".");
    case "ExerciseSet":
      return `Set: ${num(s.reps) ?? "–"} reps${num(s.weightKg) !== null ? ` at ${num(s.weightKg)} kg` : ""}.`;
    case "DailyCheckIn":
      return `Check-in on ${str(s.localDate)?.slice(0, 10) ?? "that day"}: energy ${num(s.energy) ?? "–"}, mood ${num(s.mood) ?? "–"}, recovery ${num(s.recovery) ?? "–"}.`;
    case "StepLog":
      return `${num(s.steps) ?? "–"} steps saved.`;
    case "SleepLog":
      return `Sleep saved: ${num(s.durationMin) !== null ? `${Math.floor((num(s.durationMin) as number) / 60)} h ${(num(s.durationMin) as number) % 60} min` : "details saved"}${num(s.quality) !== null ? `, quality ${num(s.quality)}/5` : ""}.`;
    default:
      return "A newer version is saved.";
  }
}
