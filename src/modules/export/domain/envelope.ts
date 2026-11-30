import { EXPORT_UNITS, type ExportModule } from "./registry";

export const EXPORT_SCHEMA_VERSION = 1;

/** The first part of the JSON document, up to and including the opening of `data`. Written once, then the tables stream in. */
export function envelopeHead(opts: {
  exportedAt: Date;
  timezone: string;
  from: string | null;
  to: string | null;
  modules: readonly ExportModule[];
}): string {
  const notes = [
    "Rows are exported as stored: ids and foreign ids (columns ending _id) are preserved so relationships can be rebuilt.",
    "Timestamps are ISO 8601 in UTC. Dates (local_date and other date columns) are YYYY-MM-DD in the given timezone.",
    "Missing values are null, never 0. Deleted rows are not exported.",
    "Definitions such as routines, programmes, recipes and your custom foods are exported in full whatever the range.",
  ];
  if (opts.modules.includes("photos")) {
    notes.push("Photos: details only. The image files are downloaded separately from the Body page.");
  }
  const head = {
    exportedAt: opts.exportedAt.toISOString(),
    app: "PULSE",
    schemaVersion: EXPORT_SCHEMA_VERSION,
    timezone: opts.timezone,
    range: { from: opts.from, to: opts.to },
    modules: opts.modules,
    units: EXPORT_UNITS,
    notes,
  };
  // Drop the closing brace so `"data":{...}` can be appended.
  return `${JSON.stringify(head).slice(0, -1)},"data":{`;
}
