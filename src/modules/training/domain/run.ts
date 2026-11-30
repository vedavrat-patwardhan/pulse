// Pure run rules: pace, the weekly progression guard and the interval timeline.

export type Pace = { secPerKm: number; kmh: number };

/** Pace is derived, never stored. Null when distance or duration is missing or not positive. */
export function pace(distanceM: number | null | undefined, durationSec: number | null | undefined): Pace | null {
  if (distanceM == null || durationSec == null || !(distanceM > 0) || !(durationSec > 0)) return null;
  const km = distanceM / 1000;
  return { secPerKm: Math.round(durationSec / km), kmh: Math.round((km / (durationSec / 3600)) * 10) / 10 };
}

/** 372 -> "6:12". */
export function formatPace(secPerKm: number): string {
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const MAX_WEEKLY_RUN_INCREASE = 0.1;
/** Body areas that block increasing run load (the pain log arrives in a later phase). */
export const RUN_BLOCKING_PAIN_AREAS = ["shin", "calf", "ankle", "foot_arch", "heel"] as const;

export type RecentPain = { area: string; intensity: number };
export type RunGuardResult = {
  allowed: boolean;
  reason: "pain" | "over_cap" | null;
  /** The most total run time (sec) allowed this week, null when there is no previous week. */
  maxAllowedSec: number | null;
  message: string;
};

/** Blocks an increase when it is > +10% on last week, or shin/calf/foot pain was logged in the last 7 days. */
export function runProgressionGuard(input: {
  lastWeeksRunSec: readonly number[];
  proposedSec: number;
  recentPain: readonly RecentPain[];
}): RunGuardResult {
  const last = input.lastWeeksRunSec.length ? input.lastWeeksRunSec[input.lastWeeksRunSec.length - 1] : null;
  const maxAllowedSec = last != null ? Math.floor(last * (1 + MAX_WEEKLY_RUN_INCREASE)) : null;
  const isIncrease = last == null || input.proposedSec > last;
  const pain = input.recentPain.some(
    (p) => p.intensity > 0 && (RUN_BLOCKING_PAIN_AREAS as readonly string[]).includes(p.area),
  );
  if (pain && isIncrease) {
    return {
      allowed: false,
      reason: "pain",
      maxAllowedSec,
      message: "Hold your run volume this week: pain in the shin, calf or foot was logged recently. Consider a professional assessment if it persists.",
    };
  }
  if (maxAllowedSec != null && input.proposedSec > maxAllowedSec) {
    return {
      allowed: false,
      reason: "over_cap",
      maxAllowedSec,
      message: "That is more than 10% above last week's run time. Increase more gradually.",
    };
  }
  return { allowed: true, reason: null, maxAllowedSec, message: "" };
}

export type IntervalType = "warmup" | "run" | "walk" | "cooldown";
export type RunBlock = { type: IntervalType; sec: number };
export type RunPrescription = { blocks: RunBlock[]; repeat?: number };
export type TimelineInterval = { index: number; type: IntervalType; sec: number; startSec: number };
export type Timeline = { intervals: TimelineInterval[]; totalSec: number };

/**
 * Flattens a prescription. Leading warm-up blocks and trailing cool-down blocks run once; the
 * blocks between them repeat `repeat` times.
 */
export function buildTimeline(prescription: RunPrescription): Timeline {
  const blocks = prescription.blocks.filter((b) => b.sec > 0);
  let start = 0;
  while (start < blocks.length && blocks[start].type === "warmup") start++;
  let end = blocks.length;
  while (end > start && blocks[end - 1].type === "cooldown") end--;
  const head = blocks.slice(0, start);
  const body = blocks.slice(start, end);
  const tail = blocks.slice(end);
  const repeat = Math.max(1, Math.floor(prescription.repeat ?? 1));
  const flat: RunBlock[] = [...head];
  for (let i = 0; i < repeat; i++) flat.push(...body);
  flat.push(...tail);
  let t = 0;
  const intervals = flat.map((b, index) => {
    const interval = { index, type: b.type, sec: b.sec, startSec: t };
    t += b.sec;
    return interval;
  });
  return { intervals, totalSec: t };
}

export type IntervalPosition = {
  index: number;
  type: IntervalType;
  sec: number;
  remainingSec: number;
  next: { type: IntervalType; sec: number } | null;
  done: boolean;
};

/** Which interval `elapsedSec` falls in. After the end it reports the last interval as done. */
export function intervalAt(timeline: Timeline, elapsedSec: number): IntervalPosition | null {
  const { intervals, totalSec } = timeline;
  if (intervals.length === 0) return null;
  const t = Math.max(0, elapsedSec);
  if (t >= totalSec) {
    const last = intervals[intervals.length - 1];
    return { index: last.index, type: last.type, sec: last.sec, remainingSec: 0, next: null, done: true };
  }
  let i = intervals.findIndex((iv) => t < iv.startSec + iv.sec);
  if (i < 0) i = intervals.length - 1;
  const cur = intervals[i];
  const nxt = intervals[i + 1];
  return {
    index: i,
    type: cur.type,
    sec: cur.sec,
    remainingSec: Math.ceil(cur.startSec + cur.sec - t),
    next: nxt ? { type: nxt.type, sec: nxt.sec } : null,
    done: false,
  };
}

/** Total seconds spent in "run" intervals. */
export function totalRunSec(prescription: RunPrescription): number {
  return buildTimeline(prescription).intervals.filter((i) => i.type === "run").reduce((a, i) => a + i.sec, 0);
}

export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** "6 x (1:05 run / 1:50 walk), 5 min warm-up and cool-down" */
export function describeRunPrescription(p: RunPrescription): string {
  const tl = buildTimeline(p);
  const run = tl.intervals.find((i) => i.type === "run");
  const walk = tl.intervals.find((i) => i.type === "walk");
  const warm = tl.intervals.find((i) => i.type === "warmup");
  const reps = tl.intervals.filter((i) => i.type === "run").length;
  if (!run) return "";
  const body = walk ? `${reps} x (${mmss(run.sec)} run / ${mmss(walk.sec)} walk)` : `${reps} x ${mmss(run.sec)} run`;
  return warm ? `${body}, ${Math.round(warm.sec / 60)} min warm-up and cool-down` : body;
}
