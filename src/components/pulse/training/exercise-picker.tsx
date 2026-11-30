"use client";

import { useEffect, useState } from "react";
import { SearchInput } from "@/components/search-input";
import { Sheet } from "@/components/sheet";
import { listExercisesAction } from "@/app/(app)/train/actions";
import type { ExerciseView } from "@/modules/training";

const KINDS = [
  { value: "", label: "All" },
  { value: "strength", label: "Strength" },
  { value: "cardio", label: "Cardio" },
  { value: "asana", label: "Yoga" },
  { value: "mobility", label: "Mobility" },
  { value: "stretch", label: "Stretch" },
  { value: "breathwork", label: "Breath" },
] as const;

/** A searchable list of library exercises in a sheet. Calls `onPick` and closes. */
export function ExercisePicker({
  open,
  onOpenChange,
  title,
  defaultKind = "",
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  defaultKind?: string;
  onPick: (exercise: ExerciseView) => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState(defaultKind);
  const [items, setItems] = useState<ExerciseView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listExercisesAction({ search: query || undefined, kind: (kind || undefined) as ExerciseView["kind"] | undefined, limit: 80 })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setItems(res.data);
          setError(null);
        } else setError(res.error);
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load exercises. Try again.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, kind, query]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={title} side="right" width={440}>
      <div className="space-y-3">
        <SearchInput placeholder="Search exercises" shortcut={null} onSearch={setQuery} aria-label="Search exercises" />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              aria-pressed={kind === k.value}
              onClick={() => setKind(k.value)}
              className={`min-h-8 rounded-full px-3 text-[13px] ${kind === k.value ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-accent"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        {error ? (
          <p role="alert" className="text-[14px] text-destructive">{error}</p>
        ) : items === null ? (
          <p className="text-[14px] text-muted-foreground" role="status">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-[14px] text-muted-foreground">No exercises match.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {items.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => { onPick(e); onOpenChange(false); }} className="flex min-h-12 w-full flex-col items-start justify-center py-2 text-left hover:bg-accent/50">
                  <span className="text-[15px]">{e.name}{e.isCustom ? " (yours)" : ""}</span>
                  <span className="text-[12px] text-muted-foreground">{[e.primaryMuscles.slice(0, 2).join(" · "), e.equipment].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
