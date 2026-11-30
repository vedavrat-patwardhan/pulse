"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createDefaultTemplatesAction,
  createTemplateAction,
  deleteTemplateAction,
  duplicateTemplateAction,
  updateTemplateAction,
} from "@/app/(app)/plan/actions";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { Switch } from "@/components/switch";
import { toast } from "@/components/toast-stack";

export type RoutineRow = {
  id: string;
  name: string;
  summary: string;
  itemCount: number;
  active: boolean;
  priority: number;
  version: number;
};

export function RoutinesList({ templates }: { templates: RoutineRow[] }) {
  const router = useRouter();
  // Versions move on every save; keep the latest here and reset when the server sends fresh rows.
  const [source, setSource] = React.useState(templates);
  const [rows, setRows] = React.useState(templates);
  if (source !== templates) {
    setSource(templates);
    setRows(templates);
  }
  const [busy, setBusy] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<RoutineRow | null>(null);

  const createNew = async () => {
    setCreating(true);
    const res = await createTemplateAction({ name: "New routine", recurrence: { type: "weekly", days: [1, 2, 3, 4, 5] } });
    if (!res.ok) {
      setCreating(false);
      toast.error(res.error);
      return;
    }
    router.push(`/plan/routines/${res.data.id}`);
  };

  const createDefaults = async () => {
    const res = await createDefaultTemplatesAction();
    if (!res.ok) throw new Error(res.error);
    router.refresh();
  };

  const duplicate = async (row: RoutineRow) => {
    setBusy(row.id);
    const res = await duplicateTemplateAction({ id: row.id });
    setBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Duplicated “${row.name}”`);
    router.refresh();
  };

  const setActive = async (row: RoutineRow, active: boolean) => {
    const res = await updateTemplateAction({ id: row.id, baseVersion: row.version, patch: { active } });
    if (!res.ok) {
      toast.error(res.error);
      if (res.code === "conflict") router.refresh();
      throw new Error(res.error);
    }
    setRows((all) => all.map((r) => (r.id === row.id ? { ...r, active, version: res.data.version } : r)));
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        scene="inbox"
        title="No routines yet"
        description="A routine is a day's template: wake, train, meals, work, wind-down. Start with the defaults, or build your own."
        action={{ label: "Create default routines", onAction: createDefaults, pendingLabel: "Creating", successLabel: "Created" }}
        secondaryAction={{ label: "Start from scratch", onAction: createNew }}
        className="mt-8"
      />
    );
  }

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {rows.length} {rows.length === 1 ? "routine" : "routines"}. Higher priority wins when two apply to the same day.
        </p>
        <Button size="sm" onClick={createNew} loading={creating} statusLabels={{ pending: "Creating" }}>
          New routine
        </Button>
      </div>

      <ul className="mt-4 divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <Link href={`/plan/routines/${row.id}`} className="min-w-0 flex-1 basis-56 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
              <span className={`block truncate text-[15px] font-medium ${row.active ? "text-foreground" : "text-muted-foreground"}`}>{row.name}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                {row.summary} · {row.itemCount} {row.itemCount === 1 ? "item" : "items"} · Priority {row.priority}
              </span>
            </Link>
            <div className="flex items-center gap-1">
              <Button size="xs" variant="ghost" onClick={() => duplicate(row)} disabled={busy === row.id}>
                Duplicate
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setDeleting(row)} disabled={busy === row.id}>
                Delete
              </Button>
            </div>
            <Switch size="sm" checked={row.active} onCheckedChange={(next) => setActive(row, next)} aria-label={`${row.name} is ${row.active ? "active" : "paused"}`} label={row.active ? "Active" : "Paused"} />
          </li>
        ))}
      </ul>

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        size="sm"
        title={deleting ? `Delete “${deleting.name}”?` : "Delete routine"}
        description="Days already planned from it keep their activities. It stops applying to days that haven't been planned yet."
      >
        {deleting && (
          <DeleteForm
            row={deleting}
            onCancel={() => setDeleting(null)}
            onDeleted={() => {
              toast.success(`Deleted “${deleting.name}”`);
              setDeleting(null);
              router.refresh();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function DeleteForm({ row, onCancel, onDeleted }: { row: RoutineRow; onCancel: () => void; onDeleted: () => void }) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Keep it
        </Button>
        <Button
          variant="destructive"
          loading={pending}
          statusLabels={{ pending: "Deleting" }}
          onClick={async () => {
            setPending(true);
            const res = await deleteTemplateAction({ id: row.id, baseVersion: row.version });
            setPending(false);
            if (!res.ok) setError(res.error);
            else onDeleted();
          }}
        >
          Delete routine
        </Button>
      </div>
    </div>
  );
}
