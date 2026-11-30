"use server";

import { runAction } from "@/lib/run-action";
import {
  deleteAssessment,
  recordAssessment,
  type DeleteAssessmentInput,
  type RecordAssessmentInput,
} from "@/modules/assessments";

const PATHS = ["/insights/assessments", "/insights", "/me/body"] as const;

export async function recordAssessmentAction(input: RecordAssessmentInput) {
  return runAction(PATHS, (ctx) => recordAssessment(ctx, input));
}

export async function deleteAssessmentAction(input: DeleteAssessmentInput) {
  return runAction(PATHS, (ctx) => deleteAssessment(ctx, input));
}
