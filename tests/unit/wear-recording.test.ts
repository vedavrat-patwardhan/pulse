import { expect, it } from "vitest";
import { recordingSchema, summarizeRecording } from "@/modules/wear/recording";

const data = {
  id: "5c40618a-419c-47ef-83c8-6f551c253ddb", kind: "gym", title: "Gym",
  start: 1796600000000, end: 1796600060000, mode: "plan",
  segments: [{ name: "Row", rest: false, skipped: false, seconds: 30, reps: 6 }],
  heart: [],
};
it("keeps missing readings unknown and steps separate from confirmed reps", () => {
  const summary = summarizeRecording(recordingSchema.parse(data));
  expect(summary).toMatchObject({ avgHr: null, maxHr: null, minHr: null, workSec: 30 });
  expect(summary.detectedReps).toBeUndefined();
  expect(summary.steps).toBeUndefined();
});
it("rejects malformed timing, empty sessions, impossible pulses and unsorted data", () => {
  for (const invalid of [
    { heart: [[4, 92], [2, 89]] }, { heart: [[61, 80]] }, { heart: [[0, 300]] },
    { end: data.start + 1000 }, { segments: [{ ...data.segments[0], skipped: true }] },
  ]) expect(recordingSchema.safeParse({ ...data, ...invalid }).success).toBe(false);
});
