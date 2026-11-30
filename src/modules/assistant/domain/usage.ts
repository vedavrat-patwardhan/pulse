// Usage and cost reporting over stored model calls. Pure: the application layer reads rows, this folds them.

import { TEMPO_MODEL } from "./constants";
import { addUsage, callCost, tierLabel, usdToInr, USD_INR, ZERO_USAGE, type AdvisorCall, type CallUsage } from "./pricing";

/** One stored message, reduced to what reporting needs. */
export type UsageRow =
  | { kind: "prompt"; conversationId: string; seq: number; createdAt: Date; prompt: string }
  | {
      kind: "call";
      conversationId: string;
      seq: number;
      createdAt: Date;
      toolNames: string[];
      /** Total input tokens as stored; the breakdown below is null for rows written before it existed. */
      inputTokens: number;
      outputTokens: number;
      uncachedInputTokens: number | null;
      cacheReadTokens: number | null;
      cacheWriteTokens: number | null;
      model: string | null;
      advisor: AdvisorCall[];
    };

export type Bucket = CallUsage & {
  calls: number;
  costUsd: number;
  /** Approximate: USD at a fixed rate, not a live one. */
  costInr: number;
  /** True when some call had no stored breakdown and was priced as all-uncached input. */
  estimate: boolean;
  /** True when some call was served by a model with no known price (its cost is left out). */
  unpriced: boolean;
};

export type UsageDay = Bucket & { date: string };
export type UsageTurn = Bucket & { id: string; at: Date; prompt: string; tools: string[]; tiers: string[] };
export type UsageReport = { days: UsageDay[]; turns: UsageTurn[]; totals: Bucket; usdInr: number; approximate: true };

const emptyBucket = (): Bucket => ({ ...ZERO_USAGE, calls: 0, costUsd: 0, costInr: 0, estimate: false, unpriced: false });

function addCall(b: Bucket, usage: CallUsage, cost: number | null, estimate: boolean, rate: number): Bucket {
  const u = addUsage(b, usage);
  const costUsd = b.costUsd + (cost ?? 0);
  return { ...b, ...u, calls: b.calls + 1, costUsd, costInr: usdToInr(costUsd, rate), estimate: b.estimate || estimate, unpriced: b.unpriced || cost === null };
}

/** The breakdown and cost of one stored call. Rows with no breakdown count all their input as uncached and are flagged. */
export function priceRow(row: Extract<UsageRow, { kind: "call" }>): { usage: CallUsage; costUsd: number | null; estimate: boolean; model: string } {
  const estimate = row.uncachedInputTokens === null;
  const usage: CallUsage = estimate
    ? { uncachedInputTokens: row.inputTokens, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: row.outputTokens }
    : { uncachedInputTokens: row.uncachedInputTokens ?? 0, cacheReadTokens: row.cacheReadTokens ?? 0, cacheWriteTokens: row.cacheWriteTokens ?? 0, outputTokens: row.outputTokens };
  const model = row.model ?? TEMPO_MODEL; // rows from before routing were all Opus
  return { usage, costUsd: callCost(usage, model, row.advisor), estimate, model };
}

/**
 * Per local day and per chat turn (a user prompt and every model call that answered it).
 * `dayOf` maps an instant to the user's local "YYYY-MM-DD". Turns come back newest first, at most `maxTurns`.
 */
export function aggregateUsage(rows: readonly UsageRow[], opts: { dayOf: (d: Date) => string; usdInr?: number; maxTurns?: number }): UsageReport {
  const rate = opts.usdInr ?? USD_INR;
  const sorted = [...rows].sort((a, b) => (a.conversationId === b.conversationId ? a.seq - b.seq : a.createdAt.getTime() - b.createdAt.getTime()));
  const days = new Map<string, Bucket>();
  const turns: UsageTurn[] = [];
  let totals = emptyBucket();
  let current: UsageTurn | null = null;

  for (const row of sorted) {
    if (row.kind === "prompt") {
      current = { ...emptyBucket(), id: `${row.conversationId}:${row.seq}`, at: row.createdAt, prompt: row.prompt, tools: [], tiers: [] };
      turns.push(current);
      continue;
    }
    const p = priceRow(row);
    const day = opts.dayOf(row.createdAt);
    days.set(day, addCall(days.get(day) ?? emptyBucket(), p.usage, p.costUsd, p.estimate, rate));
    totals = addCall(totals, p.usage, p.costUsd, p.estimate, rate);
    if (!current || current.id.split(":")[0] !== row.conversationId) {
      current = { ...emptyBucket(), id: `${row.conversationId}:${row.seq}`, at: row.createdAt, prompt: "", tools: [], tiers: [] };
      turns.push(current);
    }
    const next = addCall(current, p.usage, p.costUsd, p.estimate, rate);
    const label = tierLabel(p.model);
    Object.assign(current, next, {
      tools: [...new Set([...current.tools, ...row.toolNames])],
      tiers: label && !current.tiers.includes(label) ? [...current.tiers, label] : current.tiers,
    });
  }

  const max = opts.maxTurns ?? 20;
  return {
    days: [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, b]) => ({ ...b, date })),
    turns: turns.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, max),
    totals,
    usdInr: rate,
    approximate: true,
  };
}
