import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { ConflictError, InvalidInputError, InvalidTransitionError, NotFoundError, mapDbError } from "@/lib/errors";

export type ActionErrorCode = "conflict" | "invalid" | "not_found";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: ActionErrorCode };

/**
 * Runs a use case and maps known domain errors to a serialisable result. Next.js control-flow
 * errors (redirect, notFound) are re-thrown; any other error is reported generically.
 */
export async function toActionResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (raw) {
    const err = mapDbError(raw);
    if (err instanceof ConflictError) {
      return { ok: false, code: "conflict", error: "This was changed somewhere else. Refresh and try again." };
    }
    if (err instanceof NotFoundError) {
      return { ok: false, code: "not_found", error: err.message };
    }
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return { ok: false, code: "invalid", error: `${where}${issue?.message ?? "Invalid input."}` };
    }
    if (err instanceof InvalidTransitionError || err instanceof InvalidInputError) {
      return { ok: false, code: "invalid", error: err.message };
    }
    unstable_rethrow(err);
    console.error("[action] unexpected error", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
