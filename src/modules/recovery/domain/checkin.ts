// Pure check-in rules.

export const CHECKIN_SCALES = ["energy", "mood", "stress", "soreness", "fatigue", "motivation", "recovery"] as const;
export type CheckInScale = (typeof CHECKIN_SCALES)[number];

export type CheckInScores = Partial<Record<CheckInScale, number | null>>;

/** Scales where a higher answer is worse (stress, soreness, fatigue). */
export const HIGHER_IS_WORSE: ReadonlySet<CheckInScale> = new Set<CheckInScale>(["stress", "soreness", "fatigue"]);

function answered(scores: CheckInScores): Array<[CheckInScale, number]> {
  return CHECKIN_SCALES.flatMap((s) => {
    const v = scores[s];
    return typeof v === "number" ? [[s, v] as [CheckInScale, number]] : [];
  });
}

/** Plain mean of the answered scales (1-5), null when nothing was answered. */
export function checkInAverage(scores: CheckInScores): number | null {
  const a = answered(scores);
  if (a.length === 0) return null;
  return round1(a.reduce((s, [, v]) => s + v, 0) / a.length);
}

/**
 * Mean where stress, soreness and fatigue are flipped (6 - v) so that higher always means
 * "feeling better". Used for the recovery trend; null when nothing was answered.
 */
export function recoveryScore(scores: CheckInScores): number | null {
  const a = answered(scores);
  if (a.length === 0) return null;
  const sum = a.reduce((s, [k, v]) => s + (HIGHER_IS_WORSE.has(k) ? 6 - v : v), 0);
  return round1(sum / a.length);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export const TREND_WINDOW_DAYS = 7;
export const TREND_MIN_POINTS = 4;

export type TrendDay = { date: string; value: number | null };

export type RecoveryTrend =
  | { status: "not_enough_data"; points: number }
  | { status: "ok"; points: number; average: number; /** rolling average per day, null where its window is too thin */ series: Array<number | null> };

/**
 * 7-day rolling trend over consecutive days (oldest first). A window needs at least 4 data
 * points; the overall result is "not enough data" unless the latest window qualifies.
 */
export function recoveryTrend(days: ReadonlyArray<TrendDay>): RecoveryTrend {
  const series = days.map((_, i) => {
    const window = days.slice(Math.max(0, i - TREND_WINDOW_DAYS + 1), i + 1).flatMap((d) => (d.value === null ? [] : [d.value]));
    return window.length >= TREND_MIN_POINTS ? round1(window.reduce((s, v) => s + v, 0) / window.length) : null;
  });
  const lastWindow = days.slice(-TREND_WINDOW_DAYS).filter((d) => d.value !== null).length;
  const latest = series[series.length - 1];
  if (latest === null || latest === undefined) return { status: "not_enough_data", points: lastWindow };
  return { status: "ok", points: lastWindow, average: latest, series };
}
