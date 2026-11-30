import type { Ctx } from "@/lib/context";
import { localDayBounds, todayIn } from "@/lib/time";
import { evaluateDaily, limitMessage, LIMITS, type LimitKind } from "../domain/limits";
import { bumpWindow } from "../infrastructure/assistant-repository";

/** Thrown when a daily limit is reached. The route turns it into a calm 429. */
export class QuotaError extends Error {
  readonly code = "RATE_LIMITED" as const;
  constructor(
    readonly kind: LimitKind,
    readonly retryAfterSec: number,
  ) {
    super(limitMessage(kind, retryAfterSec));
    this.name = "QuotaError";
  }
}

/**
 * Counts usage in the user's local day (RateLimitWindow, the table the API tokens also use) and throws
 * QuotaError when over the limit. Images are checked first so a blocked photo doesn't cost a message.
 */
export async function consumeQuota(ctx: Ctx, p: { images: number; now?: Date }): Promise<void> {
  const now = p.now ?? new Date();
  const { start, end } = localDayBounds(todayIn(ctx.tz, now), ctx.tz);
  const consume = async (kind: LimitKind, by: number) => {
    if (by <= 0) return;
    const count = await bumpWindow(`tempo:${kind}:${ctx.userId}`, start, by);
    const decision = evaluateDaily(count, LIMITS[kind], now, end);
    if (!decision.allowed) throw new QuotaError(kind, decision.retryAfterSec);
  };
  await consume("images", p.images);
  await consume("messages", 1);
}
