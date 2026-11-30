import { describe, expect, it } from "vitest";
import {
  buildRingDays,
  buildRingGoals,
  buildRingValues,
  loggedForMeal,
  mealLogHref,
  mealTypeForActivity,
  mealTypeForMinute,
  quickLogFlags,
  recoveryLine,
  sleepLine,
  sleepTargetLabel,
  stepsLine,
  trainingActionLabel,
  type MealSummary,
  type RingInputs,
} from "@/components/pulse/today/today-model";

const meal = (category: string, title: string, plannedStartMinute: number, mealId: string | null = null) => ({
  category,
  title,
  plannedStartMinute,
  mealId,
});

describe("meal type from an activity", () => {
  it("uses the title when it names a meal", () => {
    expect(mealTypeForActivity(meal("meal", "Breakfast", 12 * 60))).toBe("breakfast");
    expect(mealTypeForActivity(meal("meal", "Late dinner", 9 * 60))).toBe("dinner");
    expect(mealTypeForActivity(meal("meal", "Afternoon snack", 8 * 60))).toBe("snack");
  });
  it("falls back to the time of day", () => {
    expect(mealTypeForActivity(meal("meal", "Eat", 8 * 60))).toBe("breakfast");
    expect(mealTypeForActivity(meal("meal", "Eat", 13 * 60))).toBe("lunch");
    expect(mealTypeForActivity(meal("meal", "Eat", 16 * 60))).toBe("snack");
    expect(mealTypeForActivity(meal("meal", "Eat", 20 * 60))).toBe("dinner");
  });
  it("is null for anything that is not a meal", () => {
    expect(mealTypeForActivity(meal("gym", "Breakfast club run", 8 * 60))).toBeNull();
  });
  it("maps the nearest meal for a time, wrapping past midnight", () => {
    expect(mealTypeForMinute(0)).toBe("breakfast");
    expect(mealTypeForMinute(629)).toBe("breakfast");
    expect(mealTypeForMinute(630)).toBe("lunch");
    expect(mealTypeForMinute(1500)).toBe("breakfast");
    expect(mealTypeForMinute(1300)).toBe("dinner");
  });
  it("links to the log page for the date", () => {
    expect(mealLogHref("lunch", "2026-11-30")).toBe("/nutrition/log/lunch?date=2026-11-30");
  });
});

describe("logged totals for a meal activity", () => {
  const meals: MealSummary[] = [
    { type: "breakfast", mealId: "m1", kcal: 420, proteinG: 32, entries: 3 },
    { type: "lunch", mealId: null, kcal: 0, proteinG: 0, entries: 0 },
    { type: "dinner", mealId: "m3", kcal: 700, proteinG: 45, entries: 2 },
  ];
  it("matches by mealId first", () => {
    expect(loggedForMeal(meal("meal", "Brunch", 600, "m3"), meals)?.kcal).toBe(700);
  });
  it("falls back to the meal type", () => {
    expect(loggedForMeal(meal("meal", "Breakfast", 480), meals)?.kcal).toBe(420);
  });
  it("is null when nothing was logged or it is not a meal", () => {
    expect(loggedForMeal(meal("meal", "Lunch", 780), meals)).toBeNull();
    expect(loggedForMeal(meal("gym", "Lunch", 780), meals)).toBeNull();
  });
});

describe("rings", () => {
  const full: RingInputs = { planDone: 3, planCountable: 10, proteinG: 80, proteinMinG: 130, waterMl: 750, waterTargetMl: 2500 };
  it("builds plan, protein and water when every target exists", () => {
    expect(buildRingGoals(full).map((g) => [g.id, g.goal])).toEqual([
      ["plan", 10],
      ["protein", 130],
      ["water", 2500],
    ]);
    expect(buildRingValues(full)).toEqual([3, 80, 750]);
  });
  it("leaves out a ring whose target is missing, keeping goals and values aligned", () => {
    const noProtein = { ...full, proteinMinG: null };
    expect(buildRingGoals(noProtein).map((g) => g.id)).toEqual(["plan", "water"]);
    expect(buildRingValues(noProtein)).toEqual([3, 750]);
    const none = { ...full, proteinMinG: null, waterTargetMl: null };
    expect(buildRingGoals(none).map((g) => g.id)).toEqual(["plan"]);
    expect(buildRingValues(none)).toEqual([3]);
  });
  it("leaves out rings when nutrition could not be loaded", () => {
    const failed = { ...full, proteinG: null, proteinMinG: null, waterMl: null, waterTargetMl: null };
    expect(buildRingGoals(failed).map((g) => g.id)).toEqual(["plan"]);
  });
  it("keeps the plan ring (goal 1, no value) for an empty plan", () => {
    const empty = { ...full, planCountable: 0, planDone: 0 };
    expect(buildRingGoals(empty)[0]?.goal).toBe(1);
    expect(buildRingValues(empty)[0]).toBeNull();
  });
  it("gives the viewed day live values and other days only a plan share", () => {
    const goals = buildRingGoals(full);
    const days = buildRingDays({
      weekDates: ["2026-11-29", "2026-11-30", "2026-12-01"],
      weekPct: [50, null, null],
      viewed: "2026-11-30",
      goals,
      live: buildRingValues(full),
      labelFor: (d) => ({ label: d.slice(-2), title: d }),
    });
    expect(days[0]?.values).toEqual([5, null, null]);
    expect(days[1]?.values).toEqual([3, 80, 750]);
    expect(days[2]?.values).toEqual([null, null, null]);
  });
});

describe("quick log visibility", () => {
  const base = { today: "2026-11-30", hasNext: true, sleepLogged: false };
  it("offers everything today", () => {
    expect(quickLogFlags({ ...base, date: "2026-11-30" })).toEqual({
      startNext: true,
      doneNow: true,
      water: true,
      meal: true,
      checkIn: true,
      sleep: true,
      steps: true,
      pain: true,
    });
  });
  it("hides Start next / Done now without a next activity and Sleep once logged", () => {
    const f = quickLogFlags({ ...base, date: "2026-11-30", hasNext: false, sleepLogged: true });
    expect(f.startNext || f.doneNow || f.sleep).toBe(false);
  });
  it("past days log but cannot add water or start things", () => {
    const f = quickLogFlags({ ...base, date: "2026-11-29" });
    expect(f).toMatchObject({ startNext: false, doneNow: false, water: false, meal: true, checkIn: true, steps: true });
  });
  it("future days offer no logging", () => {
    const f = quickLogFlags({ ...base, date: "2026-12-02" });
    expect(Object.values(f).some(Boolean)).toBe(false);
  });
});

describe("summary lines", () => {
  it("formats sleep with its target band", () => {
    expect(sleepLine({ durationMin: 432 }, { targetMinMin: 450, targetMaxMin: 480 })).toBe("7h 12m · target 7h30–8h");
    expect(sleepLine({ durationMin: 480 }, { targetMinMin: null, targetMaxMin: null })).toBe("8h");
    expect(sleepLine(null, { targetMinMin: 450, targetMaxMin: 480 })).toBeNull();
  });
  it("formats one-sided sleep targets", () => {
    expect(sleepTargetLabel(420, null)).toBe("7h+");
    expect(sleepTargetLabel(null, 540)).toBe("up to 9h");
    expect(sleepTargetLabel(null, null)).toBeNull();
  });
  it("treats missing steps as missing, and zero as a real value", () => {
    expect(stepsLine(null, 8000)).toBeNull();
    expect(stepsLine(0, null)).toBe("0 steps");
    expect(stepsLine(6420, 8000)).toBe("6,420 steps · target 8,000");
  });
  it("describes the check-in", () => {
    expect(recoveryLine(null)).toBeNull();
    expect(recoveryLine({ average: null })).toBe("Check-in done");
    expect(recoveryLine({ average: 3.44 })).toBe("Check-in done · average 3.4 of 5");
  });
  it("labels the training action", () => {
    expect(trainingActionLabel("gym", false)).toBe("Start workout");
    expect(trainingActionLabel("gym", true)).toBe("Resume workout");
    expect(trainingActionLabel("run", false)).toBe("Start run");
    expect(trainingActionLabel("yoga", true)).toBe("Resume session");
  });
});
