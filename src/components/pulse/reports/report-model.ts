import { formatDuration } from "@/modules/sleep/domain/sleep";
import { formatPace } from "@/modules/training/domain/run";
import type { Report } from "@/modules/reports";

// Pure: the headline numbers of a report as label / value / detail triples. Missing data says so; it is never 0.

export type Stat = { label: string; value: string; detail: string };

const days = (n: number, of: number) => `${n} of ${of} ${of === 1 ? "day" : "days"} with data`;
const r1 = (n: number) => String(Math.round(n * 10) / 10);

export function reportStats(report: Report): Stat[] {
  const s = report.stats;
  const out: Stat[] = [];

  out.push(
    s.adherence.planned > 0
      ? { label: "Planned vs completed", value: `${s.adherence.completed} of ${s.adherence.planned}`, detail: `${s.adherence.pct}% over ${s.adherence.daysCounted} finished ${s.adherence.daysCounted === 1 ? "day" : "days"}` }
      : { label: "Planned vs completed", value: "No data", detail: "No finished days with a plan" },
  );
  out.push(
    s.workouts.planned > 0
      ? { label: "Workout consistency", value: `${s.workouts.completed} of ${s.workouts.planned}`, detail: `planned workouts done${s.gymSessions > 0 ? ` · ${s.gymSessions} gym ${s.gymSessions === 1 ? "session" : "sessions"} logged` : ""}` }
      : { label: "Workout consistency", value: "No data", detail: "No workouts were planned" },
  );
  out.push(
    s.run.runs > 0
      ? {
          label: "Running",
          value: s.run.distanceM === null ? `${s.run.runs} ${s.run.runs === 1 ? "run" : "runs"}` : `${r1(s.run.distanceM / 1000)} km`,
          detail: `${s.run.runs} ${s.run.runs === 1 ? "run" : "runs"}${s.run.paceSecPerKm !== null ? ` · avg pace ${formatPace(s.run.paceSecPerKm)} /km` : ""}`,
        }
      : { label: "Running", value: "No runs", detail: "None logged" },
  );
  out.push(
    s.protein.avgG !== null
      ? { label: "Protein (avg)", value: `${Math.round(s.protein.avgG)} g`, detail: days(s.protein.days, s.days) }
      : { label: "Protein (avg)", value: "No data", detail: "No meals logged" },
  );
  out.push(
    s.water.avgMl !== null
      ? { label: "Water (avg)", value: `${Math.round(s.water.avgMl)} ml`, detail: days(s.water.days, s.days) }
      : { label: "Water (avg)", value: "No data", detail: "No water logged" },
  );
  out.push(
    s.sleep.avgMin !== null
      ? { label: "Sleep (avg)", value: formatDuration(s.sleep.avgMin), detail: `${s.sleep.nights} of ${s.days} nights logged` }
      : { label: "Sleep (avg)", value: "No data", detail: "No nights logged" },
  );
  out.push(
    s.steps.avg !== null
      ? { label: "Steps (avg)", value: Math.round(s.steps.avg).toLocaleString("en-US"), detail: days(s.steps.days, s.days) }
      : { label: "Steps (avg)", value: "No data", detail: "No steps logged" },
  );
  out.push(
    s.weight.trend !== "not enough data" && s.weight.avgKg !== null
      ? { label: "Weight (7-day avg)", value: `${r1(s.weight.avgKg)} kg`, detail: `Trend: ${s.weight.trend}` }
      : { label: "Weight (7-day avg)", value: "Not enough data", detail: s.weight.days > 0 ? "A trend needs 14 days with readings" : "No weigh-ins" },
  );
  return out;
}
