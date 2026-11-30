import "server-only";
import { revalidatePath } from "next/cache";
import { toActionResult, type ActionResult } from "@/lib/action-result";
import { getCtx } from "@/lib/get-ctx";

type ActionCtx = Awaited<ReturnType<typeof getCtx>>;

/** Shared body of every thin server action: build ctx, run the use case, revalidate, map errors. */
export function runAction<T>(
  paths: readonly string[],
  fn: (ctx: ActionCtx) => Promise<T>,
): Promise<ActionResult<T>> {
  return toActionResult(async () => {
    const ctx = await getCtx();
    const data = await fn(ctx);
    for (const p of paths) revalidatePath(p);
    return data;
  });
}
