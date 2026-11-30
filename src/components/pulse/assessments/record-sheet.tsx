"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { uuidv7 } from "uuidv7";
import { recordAssessmentAction } from "@/app/(app)/insights/assessments/actions";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { Input } from "@/components/input";
import { Sheet } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { Textarea } from "@/components/textarea";
import { TimePicker } from "@/components/time-picker";
import { toast } from "@/components/toast-stack";
import { instantToLocalMinute, plannedToInstant } from "@/lib/time";
import { checkpointLabel } from "@/modules/assessments/domain/schedule";
import {
  ASSESSMENT_SAFETY_NOTE,
  ASSESSMENT_TESTS,
  TEST_DEFINITIONS,
  TIMES_OF_DAY,
  type AssessmentTest,
  type TimeOfDay,
} from "@/modules/assessments/domain/tests";
import type { ScheduleItem } from "@/modules/assessments";
import { hhmmToMinutes } from "../onboarding/form-model";

const BTN = "min-h-11";
const SELECT = "min-h-11 w-full rounded-md border border-input bg-background px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring";

export type RecordSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tz: string;
  today: string;
  /** Checkpoints still open (not done), plus the one preselected (if any). */
  schedule: ScheduleItem[];
  preselectedId: string | null;
};

type ResultDraft = { value: string; notes: string };

const timeOfDayFor = (minute: number): TimeOfDay => (minute < 12 * 60 ? "morning" : minute < 17 * 60 ? "afternoon" : "evening");
const pad = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function TestFields({ test, draft, onChange }: { test: AssessmentTest; draft: ResultDraft; onChange: (d: ResultDraft) => void }) {
  const def = TEST_DEFINITIONS[test];
  const [open, setOpen] = useState(false);
  return (
    <fieldset className="rounded-[12px] border border-border p-3">
      <legend className="px-1 text-[14px] font-medium">{def.label}</legend>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="min-h-11 text-[13px] font-medium text-primary underline-offset-2 hover:underline"
      >
        {open ? "Hide instructions and safety notes" : "Show instructions and safety notes"}
      </button>
      {open && (
        <div className="mb-3 space-y-2 text-[13.5px]">
          <ol className="list-decimal space-y-1 pl-5">
            {def.instructions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {def.safety.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      <Input
        label={`Result (${def.unitLabel})`}
        type="number"
        inputMode="decimal"
        min={def.min}
        max={def.max}
        step={def.step}
        value={draft.value}
        onChange={(e) => onChange({ ...draft, value: e.target.value })}
        hint="Leave empty to skip this test today."
      />
      {(draft.value !== "" || def.notesPrompt) && (
        <div className="mt-2">
          <Input
            label={def.notesPrompt ? "Incline height (required)" : "Note (optional)"}
            value={draft.notes}
            onChange={(e) => onChange({ ...draft, notes: e.target.value })}
            hint={def.notesPrompt ?? undefined}
            maxLength={500}
          />
        </div>
      )}
    </fieldset>
  );
}

function RecordForm({ tz, today, schedule, preselectedId, onClose }: Omit<RecordSheetProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [id] = useState(() => uuidv7());
  const [scheduleId, setScheduleId] = useState<string>(preselectedId ?? "");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState<string | null>(() => pad(instantToLocalMinute(new Date(), today, tz)));
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() => timeOfDayFor(instantToLocalMinute(new Date(), today, tz)));
  const [fasted, setFasted] = useState(false);
  const [surface, setSurface] = useState("");
  const [footwear, setFootwear] = useState("");
  const [notes, setNotes] = useState("");
  const [drafts, setDrafts] = useState<Record<AssessmentTest, ResultDraft>>(
    () => Object.fromEntries(ASSESSMENT_TESTS.map((t) => [t, { value: "", notes: "" }])) as Record<AssessmentTest, ResultDraft>,
  );
  const [weight, setWeight] = useState("");
  const [fat, setFat] = useState("");
  const [waist, setWaist] = useState("");
  const [error, setError] = useState<string | null>(null);

  const open = schedule.filter((s) => s.status !== "done");

  const save = () => {
    setError(null);
    const minute = hhmmToMinutes(time);
    if (minute === null) return setError("Choose the time you did the tests.");
    const results = ASSESSMENT_TESTS.flatMap((test) => {
      const d = drafts[test];
      if (d.value.trim() === "") return [];
      return [{ test, value: Number(d.value), unit: TEST_DEFINITIONS[test].unit, notes: d.notes.trim() || null }];
    });
    if (results.length === 0) return setError("Enter at least one result.");
    if (results.some((r) => !Number.isFinite(r.value))) return setError("Results must be numbers.");
    if (results.some((r) => r.test === "incline_pushups" && !r.notes)) return setError("Add the incline height for the push-ups so the next test uses the same one.");
    const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
    const body = { weightKg: num(weight), bodyFatPct: num(fat), waist: num(waist) === undefined ? undefined : { value: num(waist) as number, unit: "cm" as const } };
    if ([body.weightKg, body.bodyFatPct, body.waist?.value].some((v) => v !== undefined && !Number.isFinite(v))) return setError("Body readings must be numbers.");

    startTransition(async () => {
      try {
        const res = await recordAssessmentAction({
          id,
          scheduleId: scheduleId || null,
          performedAt: plannedToInstant(date, minute, tz).toISOString(),
          conditions: {
            timeOfDay,
            fasted: fasted || undefined,
            surface: surface.trim() || undefined,
            footwear: footwear.trim() || undefined,
            notes: notes.trim() || undefined,
          },
          results,
          body,
        });
        if (!res.ok) return setError(res.error);
        toast("Assessment saved", { type: "success" });
        router.refresh();
        onClose();
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  };

  return (
    <div className="space-y-5 pb-2">
      <Alert tone="warning" title="Before you start">
        {ASSESSMENT_SAFETY_NOTE}
      </Alert>

      <div className="space-y-1.5">
        <label htmlFor="checkpoint" className="px-1 text-[13px] font-medium">Checkpoint</label>
        <select id="checkpoint" className={SELECT} value={scheduleId} onChange={(e) => setScheduleId(e.target.value)}>
          <option value="">Not linked to a checkpoint</option>
          {open.map((s) => (
            <option key={s.id} value={s.id}>
              {checkpointLabel(s.weekNumber)} (due {s.dueDate})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <DatePicker label="Date" value={date} onValueChange={(v) => v && setDate(v)} max={today} weekStartsOn={1} />
        <TimePicker label="Time" value={time} onValueChange={setTime} minuteStep={5} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="tod" className="px-1 text-[13px] font-medium">Time of day</label>
        <select id="tod" className={SELECT} value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}>
          {TIMES_OF_DAY.map((t) => (
            <option key={t} value={t}>{t[0]?.toUpperCase()}{t.slice(1)}</option>
          ))}
        </select>
      </div>

      <Switch checked={fasted} onCheckedChange={setFasted} label="Fasted (no food for several hours)" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Surface (optional)" value={surface} onChange={(e) => setSurface(e.target.value)} placeholder="Track, treadmill, pavement" maxLength={60} />
        <Input label="Footwear (optional)" value={footwear} onChange={(e) => setFootwear(e.target.value)} placeholder="Running shoes" maxLength={60} />
      </div>
      <p className="px-1 text-[13px] text-muted-foreground">Keep time of day, surface and footwear the same each time so results are comparable.</p>

      <div className="space-y-3">
        <h3 className="font-display text-[18px]">Tests</h3>
        {ASSESSMENT_TESTS.map((t) => (
          <TestFields key={t} test={t} draft={drafts[t]} onChange={(d) => setDrafts((all) => ({ ...all, [t]: d }))} />
        ))}
      </div>

      <div className="space-y-3">
        <h3 className="font-display text-[18px]">Body (optional)</h3>
        <p className="text-[13px] text-muted-foreground">Saved in Body with this date, and linked from this assessment.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Weight (kg)" type="number" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <Input label="Body fat (%)" type="number" inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} />
          <Input label="Waist at navel (cm)" type="number" inputMode="decimal" value={waist} onChange={(e) => setWaist(e.target.value)} />
        </div>
      </div>

      <Textarea label="Notes (optional)" value={notes} onValueChange={setNotes} maxLength={1000} minRows={2} maxRows={5} />

      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" className={BTN} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" className={BTN} loading={pending} onClick={save}>
          Save assessment
        </Button>
      </div>
    </div>
  );
}

/** The Record assessment flow: checkpoint, conditions, the four submaximal tests with instructions, optional body readings. */
export function RecordSheet({ open, onOpenChange, ...rest }: RecordSheetProps) {
  // A fresh form (and a fresh idempotency id) each time the sheet opens.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((s) => s + 1);
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} side="bottom" title="Record assessment" description="Four self-paced checks. Skip any you don't want to do today.">
      <RecordForm key={session} {...rest} onClose={() => onOpenChange(false)} />
    </Sheet>
  );
}
