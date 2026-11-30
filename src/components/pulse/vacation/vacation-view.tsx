"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteVacationAction, endVacationAction } from "@/app/(app)/me/vacation/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Sheet } from "@/components/sheet";
import { toast } from "@/components/toast-stack";
import { VacationForm } from "./vacation-form";
import { daysLabel, formatVacationRange, type VacationDto } from "./vacation-logic";

type Props = { today: string; current: VacationDto | null; upcoming: VacationDto[]; past: VacationDto[] };

function Row({ v, today, children }: { v: VacationDto; today: string; children: React.ReactNode }) {
  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-3">
      <div className="min-w-0">
        <p className="text-[15px] tabular-nums">{formatVacationRange(v, today)}</p>
        <p className="truncate text-[12.5px] text-muted-foreground">
          {daysLabel(v)}
          {v.note ? ` · ${v.note}` : ""}
        </p>
      </div>
      <div className="flex items-center gap-1">{children}</div>
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-border">
      <h2 className="pt-4 text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      <ul className="mt-1">{children}</ul>
    </section>
  );
}

export function VacationView({ today, current, upcoming, past }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<{ open: boolean; key: number; editing: VacationDto | null }>({ open: false, key: 0, editing: null });
  const [deleting, setDeleting] = useState<VacationDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openForm = (editing: VacationDto | null) => setForm((f) => ({ open: true, key: f.key + 1, editing }));
  const closeForm = () => setForm((f) => ({ ...f, open: false }));

  const endNow = async (v: VacationDto) => {
    setBusy(true);
    const res = await endVacationAction({ id: v.id });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Vacation ended");
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    setDeleteError(null);
    const res = await deleteVacationAction({ id: deleting.id, baseVersion: deleting.version });
    setBusy(false);
    if (!res.ok) {
      setDeleteError(res.error);
      if (res.code === "conflict") router.refresh();
      return;
    }
    toast.success("Vacation deleted");
    setDeleting(null);
    router.refresh();
  };

  const actions = (v: VacationDto) => (
    <>
      <Button size="sm" variant="ghost" onClick={() => openForm(v)} aria-label={`Edit vacation ${formatVacationRange(v, today)}`}>
        Edit
      </Button>
      <Button size="sm" variant="ghost" onClick={() => { setDeleteError(null); setDeleting(v); }} aria-label={`Delete vacation ${formatVacationRange(v, today)}`}>
        Delete
      </Button>
    </>
  );

  const empty = !current && upcoming.length === 0 && past.length === 0;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13.5px] text-muted-foreground">
          {current ? "You're on vacation. Reminders are paused and these days aren't counted as missed." : "Going away? Add your dates and PULSE stays quiet."}
        </p>
        <Button onClick={() => openForm(null)}>Add vacation</Button>
      </div>

      {empty && <p className="border-t border-border pt-4 text-[14px] text-muted-foreground">No vacations yet.</p>}

      {current && (
        <Section title="Current">
          <Row v={current} today={today}>
            <Button size="sm" variant="secondary" loading={busy} statusLabels={{ pending: "Ending" }} onClick={() => endNow(current)}>
              End now
            </Button>
            {actions(current)}
          </Row>
        </Section>
      )}
      {upcoming.length > 0 && (
        <Section title="Upcoming">
          {upcoming.map((v) => (
            <Row key={v.id} v={v} today={today}>
              {actions(v)}
            </Row>
          ))}
        </Section>
      )}
      {past.length > 0 && (
        <Section title="Past">
          {past.map((v) => (
            <Row key={v.id} v={v} today={today}>
              {actions(v)}
            </Row>
          ))}
        </Section>
      )}

      <Sheet open={form.open} onOpenChange={(o) => !o && closeForm()} title={form.editing ? "Edit vacation" : "Add vacation"} description="Pick the first and last day.">
        <VacationForm key={form.key} vacation={form.editing} onDone={closeForm} />
      </Sheet>

      <Dialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        size="sm"
        title={deleting ? `Delete ${formatVacationRange(deleting, today)}?` : "Delete vacation"}
        description="Those days go back to normal: reminders resume and they count towards your stats again."
      >
        <div className="space-y-4">
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)} disabled={busy}>
              Keep it
            </Button>
            <Button variant="destructive" loading={busy} statusLabels={{ pending: "Deleting" }} onClick={confirmDelete}>
              Delete vacation
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
