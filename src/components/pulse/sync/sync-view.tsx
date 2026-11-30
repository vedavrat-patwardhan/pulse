"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { resolveConflictAction } from "@/app/(app)/me/sync/actions";
import { Badge, type BadgeTone } from "@/components/badge";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { toast } from "@/components/toast-stack";
import type { ConflictView } from "@/modules/sync";
import { getEngine } from "@/offline/client";
import { describeOp, describeSnapshot } from "@/offline/describe";
import type { DiscardedOp } from "@/offline/engine";
import { useSyncSnapshot } from "@/offline/hooks";
import { isForeign } from "@/offline/queue";
import { statusLabel } from "@/offline/status";
import type { OpStatus, QueuedOp } from "@/offline/types";

const STATUS_WORDS: Record<OpStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Waiting", tone: "primary" },
  inflight: { label: "Sending", tone: "primary" },
  failed: { label: "Gave up", tone: "danger" },
  conflict: { label: "Needs review", tone: "warning" },
  rejected: { label: "Not accepted", tone: "danger" },
};

function download(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const SECTION = "border-t border-border pt-4";
const H2 = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

export function SyncView({ conflicts, tz }: { conflicts: ConflictView[]; tz: string }) {
  const router = useRouter();
  const snap = useSyncSnapshot();
  const { status, deviceId, userId } = snap;
  const [discarding, setDiscarding] = useState<QueuedOp | null>(null);
  const [discarded, setDiscarded] = useState<DiscardedOp[]>([]);

  const when = (ms: number) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(ms));

  useEffect(() => {
    let live = true;
    void getEngine()
      .getDiscarded()
      .then((d) => live && setDiscarded(d));
    return () => {
      live = false;
    };
  }, [snap.ops]);

  const mine = snap.ops.filter((o) => !isForeign(o, userId));
  const foreign = snap.ops.filter((o) => isForeign(o, userId));
  const retryable = mine.filter((o) => o.status === "rejected" || o.status === "failed").length;

  return (
    <div className="space-y-8">
      <section aria-label="Status" className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={status.kind === "synced" ? "success" : status.kind === "offline" ? "warning" : status.kind === "failed" ? "danger" : "primary"} dot>
            {statusLabel(status)}
          </Badge>
          <Button size="sm" variant="secondary" onClick={() => void getEngine().flush()} disabled={status.kind === "offline" || status.syncing}>
            Sync now
          </Button>
          {retryable > 0 && (
            <Button size="sm" variant="secondary" onClick={() => void getEngine().retry()}>
              Retry all ({retryable})
            </Button>
          )}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-muted-foreground">Last successful sync</dt>
          <dd className="tabular-nums">{status.lastSyncAt ? when(status.lastSyncAt) : "Not yet on this device"}</dd>
          <dt className="text-muted-foreground">This device</dt>
          <dd className="tabular-nums">{deviceId ? deviceId.slice(-8) : "…"}</dd>
        </dl>
        {!status.persistent && (
          <p role="alert" className="rounded-md border border-border bg-muted/50 p-3 text-[13px] text-warning">
            This browser can&apos;t keep changes on the device (private mode?), so pending changes are held in memory only. Keep this tab open until they sync.
          </p>
        )}
        {status.authRequired && (
          <p role="alert" className="rounded-md border border-border bg-muted/50 p-3 text-[13px] text-warning">
            You&apos;re signed out, so nothing can sync. Sign in again and your saved changes will be sent.
          </p>
        )}
      </section>

      <section aria-label="Waiting to sync" className={SECTION}>
        <h2 className={H2}>Changes on this device</h2>
        {mine.length === 0 ? (
          <p className="py-4 text-[14px] text-muted-foreground">Nothing waiting. Everything on this device is saved.</p>
        ) : (
          <ul className="mt-1">
            {mine.map((o) => (
              <OpRow key={o.opId} op={o} when={when} onDiscard={() => setDiscarding(o)} />
            ))}
          </ul>
        )}
      </section>

      {foreign.length > 0 && (
        <section aria-label="From another account" className={SECTION}>
          <h2 className={H2}>From another account</h2>
          <p className="mt-2 text-[13px] text-warning">
            These changes were saved on this device while a different account was signed in. They won&apos;t be sent from this account. Sign in as that account to sync them, or discard them.
          </p>
          <ul className="mt-1">
            {foreign.map((o) => (
              <OpRow key={o.opId} op={o} when={when} foreign onDiscard={() => setDiscarding(o)} />
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Conflicts" className={SECTION}>
        <h2 className={H2}>Changes to review{conflicts.length ? ` (${conflicts.length})` : ""}</h2>
        {conflicts.length === 0 ? (
          <p className="py-4 text-[14px] text-muted-foreground">No conflicts. Nothing was overwritten.</p>
        ) : (
          <>
            <p className="mt-2 text-[13px] text-muted-foreground">
              These were changed on another device before your change arrived. Nothing was overwritten: pick which one to keep.
            </p>
            <ul className="mt-3 space-y-3">
              {conflicts.map((c) => (
                <ConflictCard key={c.id} conflict={c} when={(iso) => when(Date.parse(iso))} onResolved={() => router.refresh()} />
              ))}
            </ul>
          </>
        )}
      </section>

      {discarded.length > 0 && (
        <section aria-label="Discarded" className={SECTION}>
          <h2 className={H2}>Discarded changes</h2>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {discarded.length} discarded {discarded.length === 1 ? "change is" : "changes are"} still kept on this device as a JSON copy.
          </p>
          <Button className="mt-2" size="sm" variant="secondary" onClick={() => download("pulse-discarded-changes.json", discarded)}>
            Download copy
          </Button>
        </section>
      )}

      <Dialog
        open={discarding !== null}
        onOpenChange={(o) => !o && setDiscarding(null)}
        size="sm"
        title="Discard this change?"
        description={discarding ? `${describeOp(discarding.name, discarding.payload)}. It will not be saved to your account. A JSON copy stays on this device.` : undefined}
        footer={({ close }) => (
          <div className="flex w-full flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => discarding && download(`pulse-change-${discarding.opId}.json`, discarding)}>
              Download copy
            </Button>
            <Button variant="ghost" className="ml-auto" onClick={close}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const id = discarding?.opId;
                close();
                if (id) void getEngine().discard(id);
              }}
            >
              Discard
            </Button>
          </div>
        )}
      >
        {null}
      </Dialog>
    </div>
  );
}

function OpRow({ op, when, foreign, onDiscard }: { op: QueuedOp; when: (ms: number) => string; foreign?: boolean; onDiscard: () => void }) {
  const words = STATUS_WORDS[op.status];
  const canRetry = !foreign && (op.status === "rejected" || op.status === "failed" || op.status === "conflict");
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 border-b border-border py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px]">{describeOp(op.name, op.payload)}</p>
        <p className="text-[12.5px] text-muted-foreground tabular-nums">
          Saved {when(op.createdAt)} · {op.attempts} {op.attempts === 1 ? "attempt" : "attempts"}
        </p>
        {op.lastError && <p className="mt-0.5 text-[12.5px] text-destructive">{op.lastError}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Badge tone={words.tone} size="sm">
          {words.label}
        </Badge>
        {canRetry && (
          <Button size="sm" variant="secondary" onClick={() => void getEngine().retry([op.opId])}>
            Retry
          </Button>
        )}
        {op.status !== "inflight" && (
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            Discard
          </Button>
        )}
      </div>
    </li>
  );
}

function ConflictCard({ conflict, when, onResolved }: { conflict: ConflictView; when: (iso: string) => string; onResolved: () => void }) {
  const [pending, start] = useTransition();
  const resolve = (choice: "client" | "server") =>
    start(async () => {
      const res = await resolveConflictAction({ id: conflict.id, choice });
      if (res.ok) {
        toast(choice === "client" ? "Kept your change" : "Kept the saved version", { type: "success" });
        onResolved();
      } else toast(res.error, { type: "error" });
    });
  return (
    <li className="rounded-[10px] border border-border bg-card p-4">
      <p className="text-[12.5px] text-muted-foreground">Found {when(conflict.detectedAt)}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <p className={H2}>Your change</p>
          <p className="mt-1 text-[14px]">{describeOp(conflict.name, conflict.clientPayload)}</p>
        </div>
        <div>
          <p className={H2}>Saved version</p>
          <p className="mt-1 text-[14px]">{describeSnapshot(conflict.entity, conflict.serverSnapshot)}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => resolve("client")} disabled={pending}>
          Keep mine
        </Button>
        <Button size="sm" variant="secondary" onClick={() => resolve("server")} disabled={pending}>
          Keep saved
        </Button>
      </div>
    </li>
  );
}
