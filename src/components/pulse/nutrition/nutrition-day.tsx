"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteEntryAction, restoreEntryAction } from "@/app/(app)/nutrition/actions";
import { mutate } from "@/offline/mutate";
import { DotMeter, type DotMeterItem } from "@/components/dot-meter";
import { SwipeActions } from "@/components/swipe-actions";
import { toast } from "@/components/toast-stack";
import { BAND_WORDS, MEAL_LABEL, type BandStatus } from "@/modules/nutrition/domain/nutrition";
import type { BandView, EntryView, MealView, NutritionDay } from "@/modules/nutrition/types";
import { EntryEditor } from "./entry-editor";
import { ESTIMATE_HINT, clock, fmt0, fmtQty, timeOfDay, UNIT_LABEL } from "./format";
import { WaterPanel } from "./water-panel";

const bandText = (b: BandView, unit = "g") => {
  if (b.min !== null && b.max !== null) return `${fmt0(b.min)}–${fmt0(b.max)} ${unit}`;
  if (b.min !== null) return `${fmt0(b.min)} ${unit} or more`;
  if (b.max !== null) return `up to ${fmt0(b.max)} ${unit}`;
  return null;
};
const TONE: Record<BandStatus, string> = { under: "text-warning", in: "text-success", over: "text-warning" };

/** The /nutrition day view: calories, macro meters with bands in words, water, and the meals list. */
export function NutritionDayView({ day, tz }: { day: NutritionDay; tz: string }) {
  const [editing, setEditing] = useState<EntryView | null>(null);
  const { totals, targets, bands } = day;

  // Carbs have no target of their own: the reference is what is left of the calorie target after protein and fat midpoints.
  const mid = (a: number | null, b: number | null) => (a !== null && b !== null ? (a + b) / 2 : (a ?? b));
  const pMid = mid(targets.proteinMinG, targets.proteinMaxG);
  const fMid = mid(targets.fatMinG, targets.fatMaxG);
  const carbsRef =
    targets.kcalTarget !== null && pMid !== null && fMid !== null
      ? Math.max(0, Math.round((targets.kcalTarget - 4 * pMid - 9 * fMid) / 4))
      : null;

  const meters: DotMeterItem[] = [];
  const pGoal = targets.proteinMaxG ?? targets.proteinMinG;
  const fGoal = targets.fatMaxG ?? targets.fatMinG;
  if (pGoal) meters.push({ key: "protein", label: "Protein", value: totals.proteinG, goal: pGoal, unit: "g" });
  if (carbsRef) meters.push({ key: "carbs", label: "Carbs", value: totals.carbsG, goal: carbsRef, unit: "g" });
  if (fGoal) meters.push({ key: "fat", label: "Fat", value: totals.fatG, goal: fGoal, unit: "g" });
  if (targets.fibreTargetG) meters.push({ key: "fibre", label: "Fibre", value: totals.fibreG ?? 0, goal: targets.fibreTargetG, unit: "g" });

  const rows: { key: string; label: string; value: string; band: BandView | null }[] = [
    { key: "protein", label: "Protein", value: `${fmt0(totals.proteinG)} g`, band: bands.protein },
    { key: "carbs", label: "Carbs", value: `${fmt0(totals.carbsG)} g`, band: null },
    { key: "fat", label: "Fat", value: `${fmt0(totals.fatG)} g`, band: bands.fat },
    { key: "fibre", label: "Fibre", value: totals.fibreG === null ? "not logged" : `${fmt0(totals.fibreG)} g`, band: bands.fibre },
  ];

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
      <div className="order-2 space-y-6 lg:order-1">
        <h2 className="sr-only">Meals</h2>
        {day.meals.map((m) => (
          <MealSection key={m.type} meal={m} date={day.localDate} tz={tz} onEdit={setEditing} />
        ))}
      </div>

      <div className="order-1 space-y-6 lg:order-2">
        <section aria-label="Calories and macros" className="space-y-4">
          <div>
            <p className="font-display text-3xl tabular-nums">
              {fmt0(totals.kcal)}
              {targets.kcalTarget !== null && <span className="text-xl text-muted-foreground"> / {fmt0(targets.kcalTarget)}</span>}
              <span className="text-base text-muted-foreground"> kcal</span>
            </p>
            {day.estimateCount > 0 && (
              <p className="mt-1 text-[13px] text-muted-foreground" title={ESTIMATE_HINT}>
                ≈ includes {day.estimateCount} {day.estimateCount === 1 ? "estimate" : "estimates"}
              </p>
            )}
            {day.entryCount === 0 && <p className="mt-1 text-[13px] text-muted-foreground">Nothing logged yet.</p>}
          </div>
          {meters.length > 0 && <DotMeter title="Macros" items={meters} columns={10} rows={4} />}
          <dl className="divide-y divide-border border-y border-border text-[14px]">
            {rows.map((r) => (
              <div key={r.key} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="text-right tabular-nums">
                  <span className="font-medium">{r.value}</span>
                  {r.band && r.band.status && bandText(r.band) && (
                    <span className={`ml-2 text-[13px] ${TONE[r.band.status]}`}>
                      {BAND_WORDS[r.band.status]} ({bandText(r.band)})
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {bands.protein.status === null && <p className="text-[12.5px] text-muted-foreground">No protein target set yet. You can add one in Me.</p>}
        </section>

        <WaterPanel logs={day.water.logs} targetMl={day.water.targetMl} />
      </div>

      <EntryEditor entry={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function MealSection({ meal, date, tz, onEdit }: { meal: MealView; date: string; tz: string; onEdit: (e: EntryView) => void }) {
  const router = useRouter();
  const href = `/nutrition/log/${meal.type}?date=${date}`;
  const label = MEAL_LABEL[meal.type];
  const when = meal.loggedAt ? timeOfDay(meal.loggedAt, tz) : meal.plannedMinute !== null ? `planned ${clock(meal.plannedMinute)}` : null;

  async function remove(e: EntryView) {
    const input = { id: e.id, baseVersion: e.version };
    const res = await mutate({ name: "food.delete", payload: input, fallback: undefined }, () => deleteEntryAction(input));
    if (!res.ok) {
      toast(res.error, { type: "error" });
      if (res.code === "conflict") router.refresh();
      throw new Error(res.error);
    }
    toast(`Removed ${e.name}`, {
      action: {
        label: "Undo",
        onClick: () => {
          void restoreEntryAction({ id: e.id }).then((r) => {
            if (!r.ok) toast(r.error, { type: "error" });
          });
        },
      },
    });
  }

  return (
    <section aria-label={label}>
      <header className="flex items-center gap-3 border-b border-border pb-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">
            {label}
            {when && <span className="ml-2 font-normal normal-case tracking-normal">{when}</span>}
          </h3>
          {meal.entries.length > 0 && (
            <p className="mt-0.5 text-[13px] tabular-nums text-muted-foreground">
              {fmt0(meal.totals.kcal)} kcal · P {fmt0(meal.totals.proteinG)} g
            </p>
          )}
        </div>
        <Link
          href={href}
          aria-label={`Log ${label.toLowerCase()}`}
          className="inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <Plus aria-hidden className="size-5" />
        </Link>
      </header>
      {meal.entries.length === 0 ? (
        <Link href={href} className="flex min-h-11 items-center text-[14px] text-muted-foreground hover:text-foreground">
          Log ▸
        </Link>
      ) : (
        <ul>
          {meal.entries.map((e) => (
            <li key={e.id}>
              <SwipeActions
                label={e.name}
                trailing={[{ id: "delete", label: "Delete", icon: <Trash2 aria-hidden className="size-4" />, tone: "destructive", removes: true, onAction: () => remove(e) }]}
              >
                <button
                  type="button"
                  onClick={() => onEdit(e)}
                  className="flex min-h-14 w-full items-center gap-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">
                      {e.name}
                      {e.isEstimate && (
                        <span title={ESTIMATE_HINT} className="ml-1 text-muted-foreground">
                          ≈
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">
                      {e.unit === "serving" && e.servingLabel ? `${fmtQty(e.quantity)} × ${e.servingLabel}` : `${fmtQty(e.quantity)} ${UNIT_LABEL[e.unit]}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-[13px] tabular-nums">
                    <span className="block font-medium">{fmt0(e.macros.kcal)} kcal</span>
                    <span className="block text-muted-foreground">P {fmt0(e.macros.proteinG)} g</span>
                  </span>
                </button>
              </SwipeActions>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
