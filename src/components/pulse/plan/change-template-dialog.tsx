"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { applyTemplateToDayAction } from "@/app/(app)/plan/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Select } from "@/components/select";
import { toast } from "@/components/toast-stack";
import { formatDayLabel, type PlanDayView } from "./plan-logic";

export type TemplateOption = { id: string; name: string; summary: string; itemCount: number };

/** "Change routine for this day": applies a template to one date only. Started activities are never touched. */
export function ChangeTemplateDialog({
  day,
  templates,
  onClose,
}: {
  day: PlanDayView | null;
  templates: TemplateOption[];
  onClose: () => void;
}) {
  // Keep the last day around so the dialog's content doesn't vanish while it closes.
  const [last, setLast] = React.useState(day);
  if (day && day !== last) setLast(day);
  const shown = day ?? last;

  return (
    <Dialog
      open={day !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="sm"
      title={shown ? `Change routine for ${formatDayLabel(shown.localDate)}` : "Change routine"}
      description="This only changes this one day. Activities you haven't started yet are replaced; anything started, finished or skipped stays as it is."
    >
      {shown && <ChangeTemplateForm key={shown.localDate} day={shown} templates={templates} onClose={onClose} />}
    </Dialog>
  );
}

function ChangeTemplateForm({ day, templates, onClose }: { day: PlanDayView; templates: TemplateOption[]; onClose: () => void }) {
  const router = useRouter();
  const [choice, setChoice] = React.useState<string | null>(
    templates.find((t) => t.id === day.templateId)?.id ?? templates[0]?.id ?? null,
  );
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (templates.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">You don&apos;t have any routines yet. Create one first, then come back to apply it to this day.</p>
        <Link href="/plan/routines" className="inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline">
          Go to routines
        </Link>
      </div>
    );
  }

  const chosen = templates.find((t) => t.id === choice);

  const apply = async () => {
    if (!chosen) return;
    setPending(true);
    setError(null);
    const res = await applyTemplateToDayAction({ localDate: day.localDate, templateId: chosen.id });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      if (res.code === "conflict") router.refresh();
      return;
    }
    const { removed, added, kept } = res.data;
    toast.success(`${chosen.name} applied to ${formatDayLabel(day.localDate)}`, {
      description: `${added} added, ${removed} replaced, ${kept} kept as they were.`,
    });
    onClose();
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Select
        label="Routine for this day"
        value={choice}
        onValueChange={setChoice}
        options={templates.map((t) => ({ value: t.id, label: t.name, description: `${t.summary} · ${t.itemCount} ${t.itemCount === 1 ? "item" : "items"}` }))}
        hint={day.templateName ? `Currently: ${day.templateName}` : "This day has no routine yet."}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button onClick={apply} loading={pending} statusLabels={{ pending: "Applying" }} disabled={!chosen}>
          Apply routine
        </Button>
      </div>
    </div>
  );
}
