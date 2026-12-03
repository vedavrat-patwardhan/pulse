"use server";

import { runAction } from "@/lib/run-action";
import { setProgrammePaused } from "@/modules/training/application/programme";
import {
  abandonSession,
  addExerciseToSession,
  addSessionTemplateExercise,
  createCustomExercise,
  createDefaultProgramme,
  deleteCustomExercise,
  deleteSet,
  finishSession,
  listExercises,
  logSet,
  noteSessionExercise,
  pauseSession,
  removeSessionTemplateExercise,
  reorderSessionExercises,
  reorderSessionTemplateExercises,
  resumeSession,
  startSession,
  startSessionForActivity,
  substituteExercise,
  updateCustomExercise,
  updateSessionTemplateExercise,
  updateSet,
  type AddExerciseToSessionInput,
  type AddTemplateExerciseInput,
  type CreateCustomExerciseInput,
  type CreateDefaultProgrammeInput,
  type DeleteCustomExerciseInput,
  type DeleteSetInput,
  type FinishSessionInput,
  type ListExercisesInput,
  type LogSetInput,
  type NoteSessionExerciseInput,
  type RemoveTemplateExerciseInput,
  type ReorderSessionExercisesInput,
  type ReorderTemplateExercisesInput,
  type SessionRefInput,
  type StartSessionForActivityInput,
  type StartSessionInput,
  type SubstituteExerciseInput,
  type UpdateCustomExerciseInput,
  type UpdateSetInput,
  type UpdateTemplateExerciseInput,
} from "@/modules/training";

const HOME = ["/train", "/today", "/plan"] as const;
const PROGRAMME = ["/train", "/train/programme"] as const;
const LIBRARY = ["/train/library"] as const;

// ── Starting and finishing ──────────────────────────────────────────────────
export async function startSessionAction(input: StartSessionInput) {
  return runAction(HOME, (ctx) => startSession(ctx, input));
}
export async function startSessionForActivityAction(input: StartSessionForActivityInput) {
  return runAction(HOME, (ctx) => startSessionForActivity(ctx, input));
}
export async function finishSessionAction(input: FinishSessionInput) {
  return runAction([...HOME, "/train/history"], (ctx) => finishSession(ctx, input));
}
export async function abandonSessionAction(input: SessionRefInput) {
  return runAction(HOME, (ctx) => abandonSession(ctx, input));
}
export async function pauseSessionAction(input: SessionRefInput) {
  return runAction(["/today"], (ctx) => pauseSession(ctx, input));
}
export async function resumeSessionAction(input: SessionRefInput) {
  return runAction(["/today"], (ctx) => resumeSession(ctx, input));
}

// ── Inside a session (the client refreshes the page itself) ─────────────────
export async function logSetAction(input: LogSetInput) {
  return runAction([], (ctx) => logSet(ctx, input));
}
export async function updateSetAction(input: UpdateSetInput) {
  return runAction([], (ctx) => updateSet(ctx, input));
}
export async function deleteSetAction(input: DeleteSetInput) {
  return runAction([], (ctx) => deleteSet(ctx, input));
}
export async function addExerciseToSessionAction(input: AddExerciseToSessionInput) {
  return runAction([], (ctx) => addExerciseToSession(ctx, input));
}
export async function substituteExerciseAction(input: SubstituteExerciseInput) {
  return runAction([], (ctx) => substituteExercise(ctx, input));
}
export async function reorderSessionExercisesAction(input: ReorderSessionExercisesInput) {
  return runAction([], (ctx) => reorderSessionExercises(ctx, input));
}
export async function noteSessionExerciseAction(input: NoteSessionExerciseInput) {
  return runAction([], (ctx) => noteSessionExercise(ctx, input));
}

// ── Programme ───────────────────────────────────────────────────────────────
export async function createDefaultProgrammeAction(input: CreateDefaultProgrammeInput) {
  return runAction(HOME, async (ctx) => (await createDefaultProgramme(ctx, input)).plan.id);
}
export async function setProgrammePausedAction(input: { id: string; paused: boolean }) {
  return runAction([...HOME, "/train/programme", "/train/coach"], (ctx) => setProgrammePaused(ctx, input));
}
export async function updateTemplateExerciseAction(input: UpdateTemplateExerciseInput) {
  return runAction(PROGRAMME, (ctx) => updateSessionTemplateExercise(ctx, input));
}
export async function addTemplateExerciseAction(input: AddTemplateExerciseInput) {
  return runAction(PROGRAMME, (ctx) => addSessionTemplateExercise(ctx, input));
}
export async function removeTemplateExerciseAction(input: RemoveTemplateExerciseInput) {
  return runAction(PROGRAMME, (ctx) => removeSessionTemplateExercise(ctx, input));
}
export async function reorderTemplateExercisesAction(input: ReorderTemplateExercisesInput) {
  return runAction(PROGRAMME, (ctx) => reorderSessionTemplateExercises(ctx, input));
}

// ── Library ─────────────────────────────────────────────────────────────────
export async function listExercisesAction(input: ListExercisesInput) {
  return runAction([], (ctx) => listExercises(ctx, input));
}
export async function createCustomExerciseAction(input: CreateCustomExerciseInput) {
  return runAction(LIBRARY, (ctx) => createCustomExercise(ctx, input));
}
export async function updateCustomExerciseAction(input: UpdateCustomExerciseInput) {
  return runAction(LIBRARY, (ctx) => updateCustomExercise(ctx, input));
}
export async function deleteCustomExerciseAction(input: DeleteCustomExerciseInput) {
  return runAction(LIBRARY, (ctx) => deleteCustomExercise(ctx, input));
}
