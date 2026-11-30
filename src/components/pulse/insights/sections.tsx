"use client";

import Link from "next/link";
import { ActivityHeatmap } from "@/components/activity-heatmap";
import { CompareBars } from "@/components/compare-bars";
import type { InsightsData } from "@/modules/analytics";
import { formatPace } from "@/modules/training/domain/run";
import { dayMonth } from "../me/date-label";
import { BarSeriesChart, MiniSeriesChart } from "./charts";
import { dataLine, fmt, hoursText } from "./format";
import { MetricCard, hitNote } from "./metric-card";

const H2 = "font-display text-[22px] leading-tight";
const GRID = "grid gap-4 lg:grid-cols-2";
const LABEL = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

export type SectionProps = { data: InsightsData; query: string };
export type TrainingProps = { data: InsightsData; onCompareChange: (on: boolean) => void };

const href = (metric: string, query: string) => `/insights/${metric}${query}`;

export function BodySection({ data, query }: SectionProps) {
  const { weight, bodyFat, waist, muscle } = data.body;
  return (
    <section aria-labelledby="body-h" className="space-y-3">
      <h2 id="body-h" className={H2}>Body</h2>
      <div className={GRID}>
        <MetricCard block={weight} href={href("weight", query)} showRolling note="Dots are single weigh-ins; the line is the 7-day average, shown once a week has 4 or more readings." />
        <MetricCard block={waist} href={href("waist", query)} />
        <MetricCard block={bodyFat} href={href("body_fat", query)} showRolling note="Body fat from a scale or watch is an estimate." />
        <MetricCard block={muscle} showRolling note="Muscle mass from a scale or watch is an estimate." />
      </div>
    </section>
  );
}

export function TrainingSection({ data, onCompareChange }: TrainingProps) {
  const t = data.training;
  const compared = data.compare !== null;
  const runMinutes = t.runWeeks.map((w) => ({ date: w.weekStart, value: w.durationSec === null ? null : Math.round(w.durationSec / 60) }));
  const runSummary = `Run minutes per week. ${t.runWeeks.filter((w) => w.runs > 0).length} of ${t.runWeeks.length} weeks with runs.`;
  const volumeKey = t.weeklyVolume.length;

  return (
    <section aria-labelledby="training-h" className="space-y-3">
      <h2 id="training-h" className={H2}>Training</h2>
      <div className={GRID}>
        <section aria-label="Weekly strength volume" className="rounded-[12px] border border-border bg-card p-4">
          <h3 className={LABEL}>Weekly strength volume</h3>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            Load volume (kg × reps, working sets). {t.gymSessions} gym {t.gymSessions === 1 ? "session" : "sessions"} in this period.
          </p>
          {volumeKey === 0 ? null : (
            <CompareBars
              key={`${data.range.from}-${data.range.to}`}
              className="mt-2 border-0 p-0 shadow-none"
              title=""
              data={t.weeklyVolume.map((w) => ({ key: w.key, label: w.label, title: `Week of ${dayMonth(w.key)}`, current: w.current, previous: w.previous }))}
              currentLabel="This period"
              previousLabel="Previous period"
              compared={compared}
              onComparedChange={onCompareChange}
              format={{ maximumFractionDigits: 0 }}
            />
          )}
          {t.weeksWithoutVolume.length > 0 && (
            <p className="mt-2 text-[12.5px] text-muted-foreground">
              No strength sessions logged in {t.weeksWithoutVolume.join(", ")}: those weeks show as empty, not as zero volume.
            </p>
          )}
        </section>

        <section aria-label="Running" className="rounded-[12px] border border-border bg-card p-4">
          <h3 className={LABEL}>Running</h3>
          {t.runTotals.runs === 0 ? (
            <p className="mt-1 text-[14px] text-muted-foreground">No runs logged in this period.</p>
          ) : (
            <p className="mt-1 font-display text-[26px] leading-tight tabular-nums">
              {t.runTotals.distanceM === null ? `${t.runTotals.runs} runs` : `${fmt(t.runTotals.distanceM / 1000, 1)} km`}
              <span className="ml-2 font-sans text-[12px] text-muted-foreground">
                {t.runTotals.runs} {t.runTotals.runs === 1 ? "run" : "runs"}
                {t.runTotals.paceSecPerKm !== null ? ` · avg pace ${formatPace(t.runTotals.paceSecPerKm)} /km` : ""}
              </span>
            </p>
          )}
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            {t.runWeeks.filter((w) => w.runs > 0).length} of {t.runWeeks.length} weeks with runs
          </p>
          {t.runTotals.runs > 0 && (
            <>
              <div className="mt-3">
                <BarSeriesChart points={runMinutes} metric="run" unit="min" dp={0} summary={runSummary} height={176} />
              </div>
              <p className="mt-1 text-[12.5px] text-muted-foreground">Run minutes per week (bars start on the Monday).</p>
              <ul className="mt-2 divide-y divide-border text-[13px]">
                {t.runWeeks.filter((w) => w.runs > 0).map((w) => (
                  <li key={w.weekStart} className="flex flex-wrap justify-between gap-x-3 py-1.5 tabular-nums">
                    <span>{w.label} · {w.runs} {w.runs === 1 ? "run" : "runs"}</span>
                    <span className="text-muted-foreground">
                      {w.distanceM === null ? "no distance" : `${fmt(w.distanceM / 1000, 1)} km`}
                      {w.paceSecPerKm !== null ? ` · ${formatPace(w.paceSecPerKm)} /km` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section aria-label="Estimated one-rep max" className="rounded-[12px] border border-border bg-card p-4 lg:col-span-2">
          <h3 className={LABEL}>Estimated 1RM per lift (best set each week)</h3>
          <p className="mt-1 text-[12.5px] text-muted-foreground">Calculated from your working sets (1–12 reps). It is an estimate, never a test of a max lift.</p>
          {t.lifts.length === 0 ? (
            <p className="mt-3 text-[14px] text-muted-foreground">No loaded working sets in this period.</p>
          ) : (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {t.lifts.map((l) => {
                const withData = l.points.filter((p) => p.e1rm !== null);
                return (
                  <div key={l.exerciseId}>
                    <p className="text-[14px] font-medium">{l.exercise}</p>
                    <p className="text-[12.5px] text-muted-foreground tabular-nums">
                      {withData.length} of {l.points.length} weeks with data
                      {withData.length > 0 ? ` · latest ${fmt(withData[withData.length - 1]?.e1rm as number, 1)} kg` : ""}
                    </p>
                    <MiniSeriesChart
                      points={l.points.map((p) => ({ label: p.label, value: p.e1rm }))}
                      unit="kg"
                      summary={`${l.exercise}, estimated 1RM by week. ${withData.length} of ${l.points.length} weeks with data.`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-label="Personal records" className="rounded-[12px] border border-border bg-card p-4 lg:col-span-2">
          <h3 className={LABEL}>Personal records in this period</h3>
          {t.prs.length === 0 ? (
            <p className="mt-1 text-[14px] text-muted-foreground">None set in this period.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {t.prs.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 py-2 text-[14px]">
                  <span>{p.text}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{dayMonth(p.date)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[12.5px]">
            <Link href="/train/history" className="font-medium text-primary">Open training history</Link>
          </p>
        </section>
      </div>
    </section>
  );
}

export function HabitsSection({ data, query }: SectionProps) {
  const h = data.habits;
  const { sleep, water, steps, adherence } = h;
  const weeks = Math.max(1, Math.ceil(data.range.days / 7) + 1);
  const sleepNote = (
    <>
      {sleep.band ? (
        <p>Target band {sleep.band.min !== null ? hoursText(sleep.band.min) : "–"} to {sleep.band.max !== null ? hoursText(sleep.band.max) : "–"}, shaded.</p>
      ) : (
        <p>No sleep target set.</p>
      )}
      {sleep.hit && sleep.hit.of > 0 && (
        <p>Within the band on {sleep.hit.hit} of {sleep.hit.of} nights with data.</p>
      )}
      {sleep.consistency.bedtimeSdMin !== null ? (
        <p>
          Bedtime varied by about {sleep.consistency.bedtimeSdMin} min ({sleep.consistency.bedtimeWords}); wake time by about {sleep.consistency.wakeSdMin} min ({sleep.consistency.wakeWords}).
        </p>
      ) : (
        <p>Consistency needs at least 3 logged nights ({sleep.consistency.nights} so far).</p>
      )}
    </>
  );

  return (
    <section aria-labelledby="habits-h" className="space-y-3">
      <h2 id="habits-h" className={H2}>Habits</h2>
      <div className={GRID}>
        <section aria-label="Routine adherence" className="rounded-[12px] border border-border bg-card p-4 lg:col-span-2">
          <h3 className={LABEL}>Routine adherence</h3>
          {adherence.pct === null ? (
            <p className="mt-1 text-[14px] text-muted-foreground">No finished days with a plan in this period yet.</p>
          ) : (
            <p className="mt-1 font-display text-[26px] leading-tight tabular-nums">
              {adherence.pct}%
              <span className="ml-2 font-sans text-[12px] text-muted-foreground">
                {adherence.completed} of {adherence.planned} activities · {adherence.daysCounted} finished {adherence.daysCounted === 1 ? "day" : "days"}
              </span>
            </p>
          )}
          <p className="mt-1 text-[12.5px] text-muted-foreground tabular-nums">
            {adherence.daysCounted} of {data.range.days} days with a finished plan. Today is left out until it ends.
          </p>
          <div className="mt-3 overflow-x-auto">
            <ActivityHeatmap
              data={h.heatmap}
              end={data.range.to}
              weeks={weeks}
              weekStart={1}
              unit={{ one: "% completed", other: "% completed" }}
              className="border-0 p-0 shadow-none"
              aria-label="Routine adherence by day"
            />
          </div>
          <p className="mt-1 text-[12.5px] text-muted-foreground">Darker means more of that day was done. Blank squares are days with no plan, or nothing completed.</p>
        </section>

        <MetricCard block={sleep} href={href("sleep", query)} note={sleepNote} />
        <MetricCard block={water} href={href("water", query)} note={hitNote(water, "Water")} />
        <MetricCard block={steps} href={href("steps", query)} note={hitNote(steps, "Steps")} className="lg:col-span-2" />
      </div>
    </section>
  );
}

export function NutritionSection({ data, query }: SectionProps) {
  const { kcal, protein, fibre } = data.nutrition;
  return (
    <section aria-labelledby="nutrition-h" className="space-y-3">
      <h2 id="nutrition-h" className={H2}>Nutrition</h2>
      <div className={GRID}>
        <MetricCard
          block={kcal}
          href={href("kcal", query)}
          note={kcal.band ? `Shaded band: within 10% of your ${fmt(data.targets.kcalTarget ?? 0, 0)} kcal target. ${hitNote(kcal, "Calories") ?? ""}` : "No calorie target set."}
        />
        <MetricCard
          block={protein}
          href={href("protein", query)}
          note={
            <>
              {protein.band ? <p>Target band {fmt(protein.band.min ?? 0, 0)}–{fmt(protein.band.max ?? 0, 0)} g, shaded.</p> : <p>No protein target set.</p>}
              {hitNote(protein, "Protein") && <p>{hitNote(protein, "Protein")}</p>}
              <p>{dataLine(protein.n, protein.N)}; days without a logged meal are not counted as zero.</p>
            </>
          }
          className="lg:col-span-1"
        />
        <MetricCard block={fibre} note={hitNote(fibre, "Fibre") ?? "No fibre target set."} className="lg:col-span-2" />
      </div>
    </section>
  );
}
