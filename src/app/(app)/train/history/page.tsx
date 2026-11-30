import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { formatDuration, formatKm, formatPr, formatVolume, PR_LABEL, shortDate } from "@/components/pulse/training/format";
import { KIND_LABEL } from "@/components/pulse/training/routes";
import { getAppCtx } from "@/lib/get-ctx";
import { listHistory, listPersonalRecords, SESSION_KINDS } from "@/modules/training";

export const metadata: Metadata = { title: "Training history" };

type SearchParams = Promise<{ kind?: string | string[]; cursor?: string | string[] }>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const FILTERS = ["all", "gym", "run", "yoga", "mobility", "breathwork"] as const;

async function HistoryContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const ctx = await getAppCtx();
  const rawKind = first(params.kind);
  const kind = (SESSION_KINDS as readonly string[]).includes(rawKind ?? "") ? (rawKind as (typeof SESSION_KINDS)[number]) : undefined;
  const cursor = first(params.cursor) ?? null;
  const [history, records] = await Promise.all([
    listHistory(ctx, { kind, cursor: cursor && !Number.isNaN(new Date(cursor).getTime()) ? cursor : null }),
    cursor ? [] : listPersonalRecords(ctx, {}),
  ]);
  const prs = records.filter((r) => r.type === "max_weight" || r.type === "max_duration").slice(0, 8);

  return (
    <div className="py-4 md:py-6">
      <TrainHeader title="History" tab="history" description="Finished sessions and personal records" />
      <div className="mt-6 space-y-8">
        <nav aria-label="Filter by kind" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = (kind ?? "all") === f;
            return (
              <Link
                key={f}
                href={f === "all" ? "/train/history" : `/train/history?kind=${f}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-9 items-center rounded-full px-3 text-[13px] ${active ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-accent"}`}
              >
                {f === "all" ? "All" : KIND_LABEL[f]}
              </Link>
            );
          })}
        </nav>

        {prs.length > 0 && (
          <section aria-labelledby="pr-heading">
            <h2 id="pr-heading" className="font-display text-[22px]">Personal records</h2>
            <ul className="mt-3 grid gap-px overflow-hidden rounded-[10px] border border-border bg-border sm:grid-cols-2">
              {prs.map((r) => (
                <li key={r.id} className="bg-card px-4 py-3">
                  <p className="text-[15px]">{r.exerciseName}</p>
                  <p className="text-[13px] text-muted-foreground tabular-nums">{PR_LABEL[r.type] ?? r.type}: {formatPr(r)} · {shortDate(r.achievedAt.slice(0, 10))}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="sessions-heading">
          <h2 id="sessions-heading" className="font-display text-[22px]">Sessions</h2>
          {history.items.length === 0 ? (
            <p className="mt-3 text-[14px] text-muted-foreground">{kind ? "No finished sessions of this kind yet." : "Nothing here yet. Finish a session and it will appear with your numbers."}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {history.items.map((s) => (
                <li key={s.id}>
                  <Link href={`/train/history/${s.id}`} className="flex min-h-14 items-center gap-3 py-2 hover:bg-accent/40">
                    <span className="w-20 shrink-0 text-[13px] text-muted-foreground tabular-nums">{shortDate(s.localDate)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{s.templateName ?? KIND_LABEL[s.kind] ?? s.kind}</span>
                      <span className="block text-[13px] text-muted-foreground tabular-nums">
                        {formatDuration(s.durationSec)}
                        {s.volumeKg != null ? ` · ${formatVolume(s.volumeKg)} · ${s.setCount} sets` : ""}
                        {s.distanceM != null ? ` · ${formatKm(s.distanceM)}` : ""}
                        {s.rpe != null ? ` · RPE ${s.rpe}` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {history.nextCursor && (
            <Link
              href={`/train/history?${kind ? `kind=${kind}&` : ""}cursor=${encodeURIComponent(history.nextCursor)}`}
              className="mt-4 inline-flex min-h-11 items-center rounded-full border border-border px-4 text-[14px] hover:bg-accent"
            >
              Older sessions
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}

export default function HistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<TrainSkeleton />}>
      <HistoryContent searchParams={searchParams} />
    </Suspense>
  );
}
