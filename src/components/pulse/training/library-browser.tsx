"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createCustomExerciseAction, deleteCustomExerciseAction, listExercisesAction, updateCustomExerciseAction } from "@/app/(app)/train/actions";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { SearchInput } from "@/components/search-input";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { Textarea } from "@/components/textarea";
import { toast } from "@/components/toast-stack";
import type { ExerciseView } from "@/modules/training";
import { useTrainAction } from "./use-train-action";

const KIND_OPTIONS = [
  { value: "strength", label: "Strength" },
  { value: "cardio", label: "Cardio" },
  { value: "asana", label: "Yoga pose" },
  { value: "mobility", label: "Mobility" },
  { value: "stretch", label: "Stretch" },
  { value: "breathwork", label: "Breathwork" },
];
const LOAD_OPTIONS = [
  { value: "weight", label: "Weight" },
  { value: "bodyweight", label: "Bodyweight" },
  { value: "assisted", label: "Assisted" },
  { value: "time", label: "Time" },
  { value: "distance", label: "Distance" },
];
const FILTERS = [{ value: "", label: "All" }, ...KIND_OPTIONS];
const kindLabel = (k: string) => KIND_OPTIONS.find((o) => o.value === k)?.label ?? k;

type Form = { name: string; kind: string; loadType: string; muscles: string; equipment: string; rest: string; instructions: string; cautions: string };
const EMPTY: Form = { name: "", kind: "strength", loadType: "weight", muscles: "", equipment: "", rest: "", instructions: "", cautions: "" };

export function LibraryBrowser({ exercises }: { exercises: ExerciseView[] }) {
  const { run, pending } = useTrainAction();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [detail, setDetail] = useState<ExerciseView | null>(null);
  const [form, setForm] = useState<{ mode: "create" | "edit"; id?: string; version?: number; values: Form } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { router } = useTrainAction();

  const [results, setResults] = useState<{ kind: string; query: string; items: ExerciseView[]; more: boolean } | null>(null);
  const [failure, setFailure] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const filterVersion = useRef(0);
  const q = query.trim();
  const current = results?.kind === kind && results.query === q ? results : null;
  const shown = current?.items ?? (!kind && !q ? exercises.slice(0, 50) : []);
  const hasMore = current?.more ?? (!kind && !q && exercises.length > 50);
  const loading = Boolean(!current && (kind || q) && !failure);

  useEffect(() => {
    if (!kind && !q && refresh === 0) return;
    let obsolete = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await listExercisesAction({ search: q, kind: (kind || undefined) as ExerciseView["kind"] | undefined, limit: 51 });
        if (!obsolete && result.ok) {
          setResults({ kind, query: q, items: result.data.slice(0, 50), more: result.data.length > 50 });
          setFailure(false);
        } else if (!obsolete) setFailure(true);
      } catch {
        if (!obsolete) setFailure(true);
      }
    }, 180);
    return () => { obsolete = true; window.clearTimeout(timer); };
  }, [kind, q, refresh]);

  const more = async () => {
    setLoadingMore(true);
    const version = filterVersion.current;
    const result = await run(() => listExercisesAction({ search: q, kind: (kind || undefined) as ExerciseView["kind"] | undefined, limit: 51, offset: shown.length }));
    setLoadingMore(false);
    if (result && version === filterVersion.current) setResults({ kind, query: q, items: [...shown, ...result.slice(0, 50)], more: result.length > 50 });
  };

  const openEdit = (e: ExerciseView) => {
    setDetail(null);
    setForm({
      mode: "edit",
      id: e.id,
      version: e.version,
      values: { name: e.name, kind: e.kind, loadType: e.loadType, muscles: e.primaryMuscles.join(", "), equipment: e.equipment ?? "", rest: e.defaultRestSec != null ? String(e.defaultRestSec) : "", instructions: e.instructions ?? "", cautions: e.cautions ?? "" },
    });
  };

  const save = async () => {
    if (!form) return;
    const v = form.values;
    const rest = v.rest.trim() === "" ? null : Math.round(Number(v.rest));
    const payload = {
      name: v.name,
      kind: v.kind as ExerciseView["kind"],
      loadType: v.loadType as ExerciseView["loadType"],
      primaryMuscles: v.muscles.split(",").map((m) => m.trim()).filter(Boolean),
      equipment: v.equipment.trim() || null,
      defaultRestSec: rest != null && Number.isFinite(rest) ? rest : null,
      instructions: v.instructions.trim() || null,
      cautions: v.cautions.trim() || null,
    };
    const ok = await run(() =>
      form.mode === "create" ? createCustomExerciseAction(payload) : updateCustomExerciseAction({ id: form.id as string, baseVersion: form.version as number, patch: payload }),
    );
    if (ok) {
      toast(form.mode === "create" ? "Exercise added" : "Exercise updated");
      setForm(null);
      setRefresh((value) => value + 1);
      router.refresh();
    }
  };

  const remove = async (e: ExerciseView) => {
    if (!confirmDelete) return setConfirmDelete(true);
    const ok = await run(() => deleteCustomExerciseAction({ id: e.id, baseVersion: e.version }));
    if (ok) {
      setDetail(null);
      setConfirmDelete(false);
      toast("Exercise deleted");
      setRefresh((value) => value + 1);
      router.refresh();
    }
  };

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, values: { ...f.values, ...patch } } : f));

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput className="sm:max-w-sm sm:flex-1" placeholder="Search by name, muscle or equipment" shortcut={null} aria-label="Search exercises" onSearch={(value) => { filterVersion.current += 1; setFailure(false); setQuery(value.slice(0, 80)); }} />
        <Button variant="secondary" className="min-h-11" icon={<Plus aria-hidden className="size-4" />} onClick={() => setForm({ mode: "create", values: EMPTY })}>New exercise</Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Kind">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={kind === f.value} onClick={() => { if (kind !== f.value) filterVersion.current += 1; setFailure(false); setKind(f.value); }} className={`min-h-9 rounded-full px-3 text-[13px] ${kind === f.value ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-accent"}`}>
            {f.label}
          </button>
        ))}
      </div>
      <p className="mt-4 text-[13px] text-muted-foreground" aria-live="polite">{loading ? "Searching…" : `${shown.length}${hasMore ? "+" : ""} ${shown.length === 1 ? "exercise" : "exercises"}`}</p>
      {failure ? (
        <p role="alert" className="mt-3 text-sm text-muted-foreground">The library couldn’t load. <button type="button" className="underline" onClick={() => setRefresh((value) => value + 1)}>Try again</button></p>
      ) : loading ? null : shown.length === 0 ? (
        <p className="mt-6 text-[14px] text-muted-foreground">No exercises match. Try another search, or create your own.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border border-y border-border">
          {shown.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => { setDetail(e); setConfirmDelete(false); }} className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:bg-accent/40">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{e.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{[kindLabel(e.kind), e.primaryMuscles.slice(0, 2).join(" · "), e.equipment].filter(Boolean).join(" · ")}</span>
                </span>
                {e.isCustom && <Badge size="sm">Yours</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {hasMore && <Button className="mt-3" loading={loadingMore} variant="outline" onClick={() => void more()}>Show more exercises</Button>}

      <Sheet open={detail != null} onOpenChange={(o) => !o && setDetail(null)} title={detail?.name ?? ""} description={detail ? [kindLabel(detail.kind), detail.isUnilateral ? "one side at a time" : null].filter(Boolean).join(" · ") : undefined} width={440}
        footer={detail?.isCustom ? (
          <div className="flex w-full justify-between gap-2">
            <Button variant={confirmDelete ? "destructive" : "ghost"} className="min-h-11" loading={pending} onClick={() => void remove(detail)}>{confirmDelete ? "Tap again to delete" : "Delete"}</Button>
            <Button variant="secondary" className="min-h-11" onClick={() => openEdit(detail)}>Edit</Button>
          </div>
        ) : undefined}
      >
        {detail && (
          <dl className="space-y-3 text-[14px]">
            {detail.instructions && <div><dt className="text-[12px] text-muted-foreground">How to do it</dt><dd>{detail.instructions}</dd></div>}
            {detail.cautions && <div><dt className="text-[12px] text-muted-foreground">Cautions</dt><dd>{detail.cautions}</dd></div>}
            <div><dt className="text-[12px] text-muted-foreground">Muscles</dt><dd>{[...detail.primaryMuscles, ...detail.secondaryMuscles.map((m) => `${m} (secondary)`)].join(", ") || "—"}</dd></div>
            <div><dt className="text-[12px] text-muted-foreground">Equipment</dt><dd>{detail.equipment ?? "—"}</dd></div>
            <div><dt className="text-[12px] text-muted-foreground">Usual rest</dt><dd>{detail.defaultRestSec != null ? `${detail.defaultRestSec} s` : "—"}</dd></div>
          </dl>
        )}
      </Sheet>

      <Sheet open={form != null} onOpenChange={(o) => !o && setForm(null)} title={form?.mode === "edit" ? "Edit exercise" : "New exercise"} width={440}
        footer={<Button className="min-h-11" loading={pending} disabled={!form?.values.name.trim()} onClick={() => void save()}>{form?.mode === "edit" ? "Save changes" : "Add exercise"}</Button>}
      >
        {form && (
          <div className="space-y-4">
            <Input label="Name" value={form.values.name} onValueChange={(v) => set({ name: v })} maxLength={100} />
            <Select label="Kind" options={KIND_OPTIONS} value={form.values.kind} onValueChange={(v) => set({ kind: v })} />
            <Select label="How it's loaded" options={LOAD_OPTIONS} value={form.values.loadType} onValueChange={(v) => set({ loadType: v })} />
            <Input label="Main muscles" hint="Separate with commas, for example quads, glutes." value={form.values.muscles} onValueChange={(v) => set({ muscles: v })} />
            <Input label="Equipment" value={form.values.equipment} onValueChange={(v) => set({ equipment: v })} maxLength={80} />
            <Input label="Usual rest (seconds)" inputMode="numeric" value={form.values.rest} onValueChange={(v) => set({ rest: v })} />
            <Textarea label="How to do it" minRows={3} maxLength={1000} value={form.values.instructions} onValueChange={(v) => set({ instructions: v })} />
            <Textarea label="Cautions" minRows={2} maxLength={500} value={form.values.cautions} onValueChange={(v) => set({ cautions: v })} />
          </div>
        )}
      </Sheet>
    </div>
  );
}
