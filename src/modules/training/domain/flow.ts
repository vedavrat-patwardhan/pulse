import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";

export const flowKind = z.enum(["gym", "run", "yoga", "mobility", "breathwork"]);
const name = z.string().trim().min(1).max(100);
const note = z.string().trim().max(500);
const seconds = z.number().int().min(1).max(10_800);

export const flowStepSchema = z.object({
  name,
  exerciseId: z.uuid().nullable().default(null),
  durationSec: seconds.nullable().default(null),
  reps: z.number().int().min(1).max(200).nullable().default(null),
  sets: z.number().int().min(1).max(10).default(1),
  restSec: z.number().int().min(0).max(900).default(0),
  pacing: z.object({ inSec: z.number().int().min(2).max(10), outSec: z.number().int().min(2).max(10) }).nullable().optional(),
  notes: note.default(""),
}).refine((step) => (step.durationSec === null) !== (step.reps === null), "Choose a time or a rep target for each step.");

export const flowSchema = z.object({
  name,
  kind: flowKind,
  steps: z.array(flowStepSchema).min(1).max(20),
}).refine((flow) => flow.steps.reduce((count, step) => count + step.sets, 0) <= 60, "A workout can contain up to 60 sets.");

export type WorkoutFlow = z.output<typeof flowSchema>;
export type FlowStep = z.output<typeof flowStepSchema>;

export const coachProfileSchema = z.object({
  goal: z.string().trim().min(1).max(500),
  availability: z.string().trim().min(1).max(500),
  equipment: z.string().trim().max(300).default(""),
  considerations: note.default(""),
  pushups: z.number().int().min(0).max(200).nullable().default(null),
  pullups: z.number().int().min(0).max(100).nullable().default(null),
  easyCardioMin: z.number().int().min(0).max(240).nullable().default(null),
  heightCm: z.number().min(50).max(260).nullable().default(null),
  weightKg: z.number().min(20).max(500).nullable().default(null),
});

export type CoachProfile = z.output<typeof coachProfileSchema>;

export const coachProgrammeSchema = z.object({
  name,
  rationale: note,
  days: z.array(z.object({
    dayOffset: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439).nullable().default(null),
    flow: flowSchema,
  })).min(1).max(7),
}).refine((plan) => new Set(plan.days.map((day) => day.dayOffset)).size === plan.days.length, "Use one workout per day.");

export type CoachProgramme = z.output<typeof coachProgrammeSchema>;

export const logWorkoutSchema = z.object({
  id: z.uuid(),
  name,
  kind: flowKind,
  date: localDateSchema,
  startMinute: z.number().int().min(0).max(1439),
  durationMin: z.number().int().min(1).max(600).nullable(),
  rpe: z.number().int().min(1).max(10).nullable().default(null),
  distanceM: z.number().min(0).max(1_000_000).nullable().default(null),
  notes: note.default(""),
  exercises: z.array(z.object({
    exerciseId: z.uuid(),
    sets: z.number().int().min(1).max(20).default(1),
    reps: z.number().int().min(1).max(1000).nullable().default(null),
    durationSec: seconds.nullable().default(null),
    weightKg: z.number().min(0).max(1000).nullable().default(null),
    restSec: z.number().int().min(0).max(3600).nullable().optional(),
  })).max(20).default([]),
});

export type WorkoutLogInput = z.input<typeof logWorkoutSchema>;

export const flowResultSchema = z.object({
  stepIndex: z.number().int().min(0).max(19),
  setIndex: z.number().int().min(0).max(9),
  reps: z.number().int().min(0).max(1000).nullable(),
  durationSec: z.number().int().min(0).max(10_800).nullable(),
  weightKg: z.number().min(0).max(1000).nullable(),
});

export type FlowResult = z.output<typeof flowResultSchema>;

export function readFlow(prescription: unknown): WorkoutFlow | null {
  if (typeof prescription !== "object" || prescription === null || !("flow" in prescription)) return null;
  const parsed = flowSchema.safeParse(prescription.flow);
  return parsed.success ? parsed.data : null;
}

export function workoutTitle(prescription: unknown): string | null {
  if (typeof prescription === "object" && prescription !== null && "workoutTitle" in prescription && typeof prescription.workoutTitle === "string") return prescription.workoutTitle;
  return readFlow(prescription)?.name ?? null;
}

export type FlowSegment = {
  type: "work" | "rest";
  step: FlowStep;
  stepIndex: number;
  setIndex: number;
  durationSec: number | null;
};

export function flowSegments(flow: WorkoutFlow, extraRestSec = 0): FlowSegment[] {
  const segments: FlowSegment[] = [];
  flow.steps.forEach((step, stepIndex) => {
    for (let setIndex = 0; setIndex < step.sets; setIndex++) {
      const work = { type: "work" as const, step, stepIndex, setIndex, durationSec: step.durationSec };
      segments.push(work);
      const restSec = step.restSec || extraRestSec;
      if (restSec > 0 && (stepIndex < flow.steps.length - 1 || setIndex < step.sets - 1)) {
        segments.push({ ...work, type: "rest", durationSec: restSec });
      }
    }
  });
  return segments;
}

export function estimateFlowMinutes(flow: WorkoutFlow): number {
  const seconds = flowSegments(flow).reduce((sum, item) => sum + (item.durationSec ?? (item.step.reps ?? 0) * 3), 0);
  return Math.min(600, Math.ceil(seconds / 60));
}
