// What a model call costs. USD per million tokens. Pure.

import { TEMPO_MODEL } from "./constants";

export type Rates = { input: number; output: number; cacheRead: number; cacheWrite: number };
type Price = Rates & { /** Prompts longer than this many input tokens bill at `long`. */ long?: { above: number; rates: Rates } };

/** Cache writes are the 5-minute TTL kind: 1.25x the input rate. */
export const PRICING: Record<string, Price> = {
  "claude-opus-5-5": { input: 4.0, output: 20.0, cacheRead: 0.2, cacheWrite: 5.0 },
  "claude-sonnet-5-5": { input: 2.0, output: 10.0, cacheRead: 0.1, cacheWrite: 2.5 },
  // Above 100K input tokens: 0.50 / 2.50. The cache rates for that tier are not published here, so they follow the usual 0.1x / 1.25x of input.
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
    long: { above: 100_000, rates: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } },
  },
};

/** "Haiku" / "Sonnet" / "Opus" for a served model id; null when unknown. */
export function tierLabel(model: string | null | undefined): string | null {
  if (!model) return null;
  return /haiku/.test(model) ? "Haiku" : /sonnet/.test(model) ? "Sonnet" : /opus/.test(model) ? "Opus" : null;
}

/** Approximate USD to INR rate for display only. Not a live rate. */
export const USD_INR = 84;

export type CallUsage = {
  uncachedInputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
};

export const ZERO_USAGE: CallUsage = { uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };

export const addUsage = (a: CallUsage, b: CallUsage): CallUsage => ({
  uncachedInputTokens: a.uncachedInputTokens + b.uncachedInputTokens,
  cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  outputTokens: a.outputTokens + b.outputTokens,
});

/** Every input token the model read, whichever way it was billed. */
export const totalInput = (u: CallUsage) => u.uncachedInputTokens + u.cacheReadTokens + u.cacheWriteTokens;

/** USD for one call served by `model`; null when the model has no known price. */
export function costOf(usage: CallUsage, model: string | null | undefined = TEMPO_MODEL): number | null {
  const price = model ? PRICING[model] : undefined;
  if (!price) return null;
  const rates = price.long && totalInput(usage) > price.long.above ? price.long.rates : price;
  return (
    (usage.uncachedInputTokens * rates.input +
      usage.cacheReadTokens * rates.cacheRead +
      usage.cacheWriteTokens * rates.cacheWrite +
      usage.outputTokens * rates.output) /
    1_000_000
  );
}

export const usdToInr = (usd: number, rate: number = USD_INR) => usd * rate;

/** Tokens an advisor sub-inference used, billed at the advisor model's rates (not the executor's). */
export type AdvisorCall = CallUsage & { model: string | null };

/** The executor's call plus every advisor consultation it made. Null when any model in it has no known price. */
export function callCost(usage: CallUsage, model: string | null | undefined, advisor: readonly AdvisorCall[] = []): number | null {
  let total = costOf(usage, model);
  for (const a of advisor) {
    const c = costOf(a, a.model);
    total = total === null || c === null ? null : total + c;
  }
  return total;
}

/** "$0.02" style amount; small amounts keep three decimals so they never read as zero. */
export function formatUsd(usd: number): string {
  return "$" + (usd < 0.01 ? usd.toFixed(3) : usd.toFixed(2));
}
