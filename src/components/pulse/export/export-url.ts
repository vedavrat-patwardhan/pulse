import { addDays, toDbDate } from "@/lib/local-date";

export type RangeChoice = "7d" | "30d" | "90d" | "all" | "custom";

export type ExportRange = { from: string; to: string } | null;

/** The date range for a choice; `null` means everything. `custom` comes from the picker. */
export function rangeFor(choice: RangeChoice, today: string, custom: ExportRange): ExportRange {
  switch (choice) {
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "90d":
      return { from: addDays(today, -89), to: today };
    case "all":
      return null;
    case "custom":
      return custom;
  }
}

/** Inclusive number of days in a range. */
export function rangeDays(range: { from: string; to: string }): number {
  return Math.round((toDbDate(range.to).getTime() - toDbDate(range.from).getTime()) / 86_400_000) + 1;
}

/** A local Date (from the date picker) as "YYYY-MM-DD". */
export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear()).padStart(4, "0")}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function exportUrl(opts: { modules: readonly string[]; range: ExportRange; format: "json" | "csv"; table?: string }): string {
  const params = new URLSearchParams({ modules: opts.modules.join(","), format: opts.format });
  if (opts.range) {
    params.set("from", opts.range.from);
    params.set("to", opts.range.to);
  }
  if (opts.table) params.set("table", opts.table);
  return `/api/export?${params.toString()}`;
}
