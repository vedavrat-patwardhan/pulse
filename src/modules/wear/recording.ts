import { z } from "zod";
import { flowKind } from "@/modules/training/domain/flow";

const count = z.int().min(0);
const segment = z.object({
  name: z.string().trim().min(1).max(180),
  exerciseId: z.uuid().optional(),
  seconds: count.max(86400),
  rest: z.boolean(),
  skipped: z.boolean(),
  reps: count.max(1000).optional(),
  kg: z.number().min(0).max(1000).optional(),
});

export const recordingSchema = z.object({
  id: z.uuid(),
  activityId: z.uuid().optional(),
  activityVersion: z.int().positive().optional(),
  templateId: z.uuid().optional(),
  title: z.string().trim().min(1).max(180),
  kind: flowKind,
  start: count.min(1577836800000),
  end: count,
  mode: z.enum(["plan", "fixed", "manual"]),
  segments: z.array(segment).min(1).max(240),
  // Wall seconds since start, beats per minute. Gaps include paused periods.
  heart: z.array(z.tuple([count.max(86400), z.int().min(20).max(250)])).max(21600),
  steps: count.max(500000).optional(),
  kcal: z.number().min(0).max(50000).optional(),
  meters: z.number().min(0).max(1000000).optional(),
  ascent: z.number().min(0).max(50000).optional(),
  floors: z.number().min(0).max(20000).optional(),
  detectedReps: count.max(100000).optional(),
  cadence: count.max(500).optional(),
  speed: z.number().min(0).max(100).optional(),
}).refine(({ start, end, heart, segments }) => {
  const span = (end - start) / 1000;
  return span >= 0 && span <= 86400 && segments.some(s => !s.skipped && !s.rest)
    && segments.reduce((sum, s) => sum + s.seconds, 0) <= Math.ceil(span)
    && heart.every(([t], i) => t <= Math.ceil(span) && (!i || t > heart[i - 1][0]));
}, "Invalid workout times or no completed exercise.");

export type Recording = z.infer<typeof recordingSchema>;

export function readRecording(value: unknown) {
  if (!value || typeof value !== "object" || !("watch" in value)) return null;
  return recordingSchema.safeParse(value.watch).data ?? null;
}

export function summarizeRecording(data: Recording) {
  const { heart, segments, steps, meters, kcal, ascent, floors, detectedReps, cadence, speed } = data;
  const bpm = heart.map(([, rate]) => rate);
  const total = (rest: boolean) => segments.reduce((sum, s) => sum + (!s.skipped && s.rest === rest ? s.seconds : 0), 0);
  return {
    avgHr: bpm.length ? Math.round(bpm.reduce((a, b) => a + b) / bpm.length) : null,
    maxHr: bpm.length ? Math.max(...bpm) : null,
    minHr: bpm.length ? Math.min(...bpm) : null,
    workSec: total(false), restSec: total(true), skipped: segments.filter(s => s.skipped && !s.rest).length,
    steps, meters, kcal, ascent, floors, detectedReps, cadence, speed,
  };
}
