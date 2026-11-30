import { z } from "zod";
import { isLocalDate, localDateSchema, toDbDate } from "@/lib/local-date";
import { EXPORT_MODULES, findTable, tablesOf, type ExportModule } from "./domain/registry";

/** Longest explicit range an export covers (three years). Leave the range out for everything. */
export const EXPORT_MAX_RANGE_DAYS = 1096;

export const exportFormatSchema = z.enum(["json", "csv"]);
export type ExportFormat = z.infer<typeof exportFormatSchema>;

const moduleSchema = z.enum(EXPORT_MODULES);

export const exportInputSchema = z
  .object({
    modules: z.array(moduleSchema).min(1, "Pick at least one module."),
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    /** CSV only: which table of the module to write. Needed when the module has more than one. */
    table: z.string().optional(),
    format: exportFormatSchema.default("json"),
  })
  .superRefine((v, ctx) => {
    const bad = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
    if ((v.from === undefined) !== (v.to === undefined)) {
      bad("Give both a start and an end date, or neither.", "from");
    } else if (v.from !== undefined && v.to !== undefined && isLocalDate(v.from) && isLocalDate(v.to)) {
      const days = (toDbDate(v.to).getTime() - toDbDate(v.from).getTime()) / 86_400_000 + 1;
      if (days < 1) bad("The end date is before the start date.", "to");
      else if (days > EXPORT_MAX_RANGE_DAYS) bad("A range can cover at most 3 years.", "to");
    }
    if (v.format === "csv") {
      if (v.modules.length !== 1) {
        bad("CSV exports one module at a time.", "modules");
        return;
      }
      const tables = tablesOf(v.modules[0] as ExportModule);
      if (v.table) {
        const t = findTable(v.table);
        if (!t || t.module !== v.modules[0]) bad(`Unknown table "${v.table}" for ${v.modules[0]}.`, "table");
      } else if (tables.length > 1) {
        bad(`This module has several tables. Pick one: ${tables.map((t) => t.name).join(", ")}.`, "table");
      }
    } else if (v.table) {
      bad("`table` only applies to CSV exports.", "table");
    }
  });
export type ExportInput = z.input<typeof exportInputSchema>;
export type ParsedExportInput = z.output<typeof exportInputSchema>;

/** Query string -> input. `modules` is comma separated; `all` means every module. */
export function exportInputFromSearchParams(params: URLSearchParams): ExportInput {
  const rawModules = (params.get("modules") ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const modules = (rawModules.includes("all") ? [...EXPORT_MODULES] : [...new Set(rawModules)]) as ExportModule[];
  return {
    modules,
    from: params.get("from") || undefined,
    to: params.get("to") || undefined,
    table: params.get("table") || undefined,
    format: (params.get("format") || "json") as ExportFormat,
  };
}
