"use client";

import * as React from "react";
import { Check, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  deleteRoutineItemAction,
  reorderRoutineItemsAction,
  updateTemplateAction,
  upsertRoutineItemAction,
} from "@/app/(app)/plan/actions";
import { Button } from "@/components/button";
import { InlineEdit } from "@/components/inline-edit";
import { Select } from "@/components/select";
import { SortableList } from "@/components/sortable-list";
import { StepperInput } from "@/components/stepper-input";
import { Switch } from "@/components/switch";
import { TextMorph } from "@/components/text-morph";
import { TimePicker } from "@/components/time-picker";
import { toast } from "@/components/toast-stack";
import type { Category } from "@/components/pulse/category-meta";
import type { Recurrence } from "@/modules/routine/domain/recurrence";
import {
  CATEGORY_OPTIONS,
  DURATION_STEP,
  MAX_END_MINUTE,
  MIN_DURATION,
  clampItemTiming,
  describeEnd,
  isChronological,
  minuteToTime,
  sortByStart,
  suggestNextStart,
  timeToMinute,
  type WeekStart,
} from "./plan-logic";
import { RecurrenceEditor, isRecurrenceValid } from "./recurrence-editor";
import { useDebouncedSchedule, useSaveQueue, type SaveState } from "./use-save-queue";

export type EditorItem = {
  id: string;
  version: number;
  title: string;
  category: Category;
  startMinute: number;
  durationMin: number;
  isFixed: boolean;
  isOptional: boolean;
};

export type EditorTemplate = {
  id: string;
  version: number;
  name: string;
  active: boolean;
  priority: number;
  recurrence: Recurrence;
  items: EditorItem[];
};

const itemFields = (i: EditorItem) => ({
  title: i.title,
  category: i.category,
  startMinute: i.startMinute,
  durationMin: i.durationMin,
  isFixed: i.isFixed,
  isOptional: i.isOptional,
});

export function TemplateEditor({ template, weekStartsOn }: { template: EditorTemplate; weekStartsOn: WeekStart }) {
  const router = useRouter();
  const { state, enqueue } = useSaveQueue(() => router.refresh());
  const schedule = useDebouncedSchedule();

  // Local state is what you see; the server's copy is adopted whenever nothing is being saved.
  const [source, setSource] = React.useState(template);
  const [draft, setDraft] = React.useState(template);
  if (source !== template && state.status !== "saving") {
    setSource(template);
    setDraft(template);
  }

  // The version each row had when we last heard from the server. Saves run in order, so each uses the last one.
  const tplVersion = React.useRef(template.version);
  const itemVersions = React.useRef(new Map(template.items.map((i) => [i.id, i.version])));
  React.useEffect(() => {
    tplVersion.current = source.version;
    itemVersions.current = new Map(source.items.map((i) => [i.id, i.version]));
  }, [source]);

  const [adding, setAdding] = React.useState(false);
  const [notes, setNotes] = React.useState<Record<string, string>>({});

  // ── Template fields ────────────────────────────────────
  const saveTemplate = (patch: Parameters<typeof updateTemplateAction>[0]["patch"]) =>
    enqueue(async () => {
      const res = await updateTemplateAction({ id: draft.id, baseVersion: tplVersion.current, patch });
      if (res.ok) tplVersion.current = res.data.version;
      return res;
    });

  const setRecurrence = (recurrence: Recurrence) => {
    setDraft((d) => ({ ...d, recurrence }));
    if (isRecurrenceValid(recurrence)) schedule("recurrence", () => saveTemplate({ recurrence }));
  };

  // ── Items ──────────────────────────────────────────────
  const saveItem = (next: EditorItem) =>
    enqueue(async () => {
      const res = await upsertRoutineItemAction({
        templateId: draft.id,
        item: { id: next.id, baseVersion: itemVersions.current.get(next.id), ...itemFields(next) },
      });
      if (res.ok) itemVersions.current.set(next.id, res.data.version);
      return res;
    });

  const patchItem = (id: string, patch: Partial<EditorItem>, { debounce = false } = {}) => {
    const current = draft.items.find((i) => i.id === id);
    if (!current) return;
    const next = { ...current, ...patch };
    setDraft((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? next : i)) }));
    if (debounce) schedule(`item:${id}`, () => saveItem(next));
    else saveItem(next);
  };

  const setTiming = (item: EditorItem, startMinute: number, durationMin: number) => {
    const fit = clampItemTiming(startMinute, durationMin);
    setNotes((n) => {
      const next = { ...n };
      if (fit.clamped) next[item.id] = "Shortened so it ends by the end of tomorrow.";
      else delete next[item.id];
      return next;
    });
    patchItem(item.id, { startMinute: fit.startMinute, durationMin: fit.durationMin }, { debounce: true });
  };

  const addItem = async () => {
    setAdding(true);
    const startMinute = suggestNextStart(draft.items);
    const res = await upsertRoutineItemAction({
      templateId: draft.id,
      item: { title: "New activity", category: "custom", startMinute, durationMin: 30, isFixed: false, isOptional: false },
    });
    setAdding(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const row = res.data;
    itemVersions.current.set(row.id, row.version);
    setDraft((d) => ({
      ...d,
      items: [...d.items, { id: row.id, version: row.version, title: row.title, category: row.category as Category, startMinute: row.startMinute, durationMin: row.durationMin, isFixed: row.isFixed, isOptional: row.isOptional }],
    }));
  };

  const removeItem = (item: EditorItem) => {
    setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }));
    enqueue(async () => {
      const res = await deleteRoutineItemAction({ id: item.id, baseVersion: itemVersions.current.get(item.id) ?? item.version });
      if (res.ok) itemVersions.current.delete(item.id);
      return res;
    });
  };

  const reorder = (items: EditorItem[]) => {
    setDraft((d) => ({ ...d, items }));
    enqueue(async () => {
      const res = await reorderRoutineItemsAction({ templateId: draft.id, orderedIds: items.map((i) => i.id) });
      // Reordering bumps every row's version on the server.
      if (res.ok) itemVersions.current.forEach((v, id) => itemVersions.current.set(id, v + 1));
      return res;
    });
  };

  return (
    <div className="mt-6 space-y-8">
      <section aria-label="Routine" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <InlineEdit
            wrap
            label="Routine name"
            maxLength={80}
            className="min-w-0 flex-1 basis-64 text-2xl font-semibold tracking-tight"
            value={draft.name}
            validate={(v) => (v.trim() ? null : "Give the routine a name.")}
            onSave={(name) => {
              setDraft((d) => ({ ...d, name }));
              saveTemplate({ name });
              return name;
            }}
          />
          <SaveIndicator state={state} />
        </div>

        <Switch
          label="Active"
          description="Paused routines never apply to a day."
          checked={draft.active}
          onCheckedChange={(active) => {
            setDraft((d) => ({ ...d, active }));
            saveTemplate({ active });
          }}
        />

        <div className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">Schedule</h2>
          <RecurrenceEditor value={draft.recurrence} weekStartsOn={weekStartsOn} onChange={setRecurrence} />
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">Priority</h2>
          <StepperInput
            label="Priority"
            min={-100}
            max={100}
            step={1}
            value={draft.priority}
            onValueChange={(priority) => {
              setDraft((d) => ({ ...d, priority }));
              schedule("priority", () => saveTemplate({ priority }));
            }}
          />
          <p className="text-sm text-muted-foreground">When two routines apply to the same day, the higher number wins.</p>
        </div>
      </section>

      <section aria-label="Items" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-foreground">
            Items <span className="font-normal text-muted-foreground">({draft.items.length})</span>
          </h2>
          <div className="flex items-center gap-2">
            {!isChronological(draft.items) && (
              <Button size="sm" variant="ghost" onClick={() => reorder(sortByStart(draft.items))}>
                Sort by time
              </Button>
            )}
            <Button size="sm" onClick={addItem} loading={adding} statusLabels={{ pending: "Adding" }}>
              Add item
            </Button>
          </div>
        </div>

        {draft.items.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No items yet. Add what a typical day looks like, such as waking up, training or a meal.
          </p>
        ) : (
          <SortableList
            label="Routine items"
            items={draft.items}
            getLabel={(i) => i.title}
            onReorder={reorder}
            renderItem={(item) => (
              <ItemRow item={item} note={notes[item.id]} onPatch={(p, o) => patchItem(item.id, p, o)} onTiming={(s, d) => setTiming(item, s, d)} onDelete={() => removeItem(item)} />
            )}
          />
        )}
      </section>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  const text =
    state.status === "saving"
      ? "Saving…"
      : state.status === "saved"
        ? "Saved"
        : state.status === "error"
          ? `${state.message ?? "Couldn't save."} Your last change was undone.`
          : "Changes save as you make them.";
  return (
    <p role="status" aria-live="polite" className={`flex items-center gap-1.5 pt-2 text-sm ${state.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>
      {state.status === "saved" && (
        <span aria-hidden className="motion-draw inline-flex text-success">
          <Check className="size-3.5" />
        </span>
      )}
      <TextMorph animateWidth={false}>{text}</TextMorph>
    </p>
  );
}

function ItemRow({
  item,
  note,
  onPatch,
  onTiming,
  onDelete,
}: {
  item: EditorItem;
  note: string | undefined;
  onPatch: (patch: Partial<EditorItem>, options?: { debounce?: boolean }) => void;
  onTiming: (startMinute: number, durationMin: number) => void;
  onDelete: () => void;
}) {
  return (
    <div className="space-y-3 py-1">
      <div className="flex items-start gap-2">
        <InlineEdit
          wrap
          label={`Title of ${item.title}`}
          maxLength={120}
          className="min-w-0 flex-1 text-[15px] font-medium"
          value={item.title}
          validate={(v) => (v.trim() ? null : "Give it a title.")}
          onSave={(title) => {
            onPatch({ title });
            return title;
          }}
        />
        <Button size="icon" variant="ghost" aria-label={`Delete ${item.title}`} onClick={onDelete}>
          <Trash2 className="size-4" strokeWidth={1.75} />
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <TimePicker
          label="Start"
          className="w-32"
          minuteStep={5}
          value={minuteToTime(item.startMinute)}
          onValueChange={(time) => {
            const minute = time ? timeToMinute(time) : null;
            if (minute !== null) onTiming(minute, item.durationMin);
          }}
        />
        <div className="space-y-1.5">
          <span className="block text-[13px] font-medium text-foreground">Duration</span>
          <StepperInput
            label={`Duration of ${item.title}`}
            unit="min"
            step={DURATION_STEP}
            min={MIN_DURATION}
            max={MAX_END_MINUTE - Math.min(item.startMinute, 1439)}
            value={item.durationMin}
            onValueChange={(d) => onTiming(item.startMinute, d)}
          />
        </div>
        <Select
          label="Category"
          className="w-40"
          value={item.category}
          options={CATEGORY_OPTIONS}
          onValueChange={(category) => onPatch({ category: category as Category })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Switch size="sm" label="Fixed" checked={item.isFixed} onCheckedChange={(isFixed) => onPatch({ isFixed })} />
        <Switch size="sm" label="Optional" checked={item.isOptional} onCheckedChange={(isOptional) => onPatch({ isOptional })} />
        <span className="text-xs text-muted-foreground">
          {describeEnd(item.startMinute, item.durationMin)}
          {note && <span className="ml-2 text-warning">{note}</span>}
        </span>
      </div>
    </div>
  );
}
