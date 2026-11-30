import { isAssessmentTest, TEST_DEFINITIONS, type AssessmentTest } from "./tests";
import { checkpointLabel } from "./schedule";

export type AssessmentLike = {
  id: string;
  /** Local date the assessment was performed. */
  date: string;
  /** Plan week of its schedule checkpoint (0 = baseline); null for a standalone assessment. */
  weekNumber: number | null;
  results: Array<{ test: string; value: number; unit: string }>;
};

export type TestPoint = { assessmentId: string; date: string; weekNumber: number | null; label: string; value: number };

export type TestComparison = {
  test: AssessmentTest;
  unit: string;
  /** Oldest result for the test. */
  baseline: TestPoint | null;
  /** Newest result for the test. */
  latest: TestPoint | null;
  /** latest - baseline; null with fewer than two results. */
  change: number | null;
  changePct: number | null;
  /** Oldest first. */
  series: TestPoint[];
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Per test: the first result, the latest, the change and the whole series (oldest first). Tests with no results are omitted. */
export function compareResults(assessments: ReadonlyArray<AssessmentLike>): TestComparison[] {
  const sorted = [...assessments].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: TestComparison[] = [];
  for (const def of Object.values(TEST_DEFINITIONS)) {
    const series: TestPoint[] = sorted.flatMap((a) => {
      const r = a.results.find((x) => x.test === def.id && isAssessmentTest(x.test));
      return r
        ? [{ assessmentId: a.id, date: a.date, weekNumber: a.weekNumber, label: a.weekNumber === null ? a.date : checkpointLabel(a.weekNumber), value: r.value }]
        : [];
    });
    if (series.length === 0) continue;
    const baseline = series[0] as TestPoint;
    const latest = series[series.length - 1] as TestPoint;
    const change = series.length > 1 ? round1(latest.value - baseline.value) : null;
    out.push({
      test: def.id,
      unit: def.unit,
      baseline,
      latest,
      change,
      changePct: change !== null && baseline.value !== 0 ? round1((change / baseline.value) * 100) : null,
      series,
    });
  }
  return out;
}
