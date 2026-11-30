import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { CSV_BOM, csvLine } from "../domain/csv";
import { envelopeHead } from "../domain/envelope";
import { EXPORT_TABLES, findTable, tablesOf, type ExportModule, type ExportTable } from "../domain/registry";
import { columnsOf, serializeRow, type ExportColumn } from "../domain/serialize";
import { buildWhere } from "../domain/where";
import { fetchPage, fieldsOf, isSoftDeleted } from "../infrastructure/export-repository";
import { exportInputSchema, type ExportInput } from "../schemas";

const PAGE = 1000;

export type ExportResult = {
  filename: string;
  contentType: string;
  /** Streamed: the document is produced table by table, page by page. */
  stream: ReadableStream<Uint8Array>;
};

/** Rows of one table, one page at a time, already flattened. */
async function* tableRows(
  ctx: Ctx,
  table: ExportTable,
  columns: readonly ExportColumn[],
  range: { from?: string; to?: string },
): AsyncGenerator<Record<string, unknown>> {
  const where = buildWhere(table, ctx.userId, range, ctx.tz, isSoftDeleted(table));
  for (let skip = 0; ; skip += PAGE) {
    const page = await fetchPage(table, where, skip, PAGE);
    for (const row of page) yield serializeRow(table, columns, row, ctx.tz);
    if (page.length < PAGE) return;
  }
}

async function* jsonChunks(
  ctx: Ctx,
  modules: readonly ExportModule[],
  range: { from?: string; to?: string },
  exportedAt: Date,
): AsyncGenerator<string> {
  yield envelopeHead({ exportedAt, timezone: ctx.tz, from: range.from ?? null, to: range.to ?? null, modules });
  let firstModule = true;
  for (const mod of modules) {
    yield `${firstModule ? "" : ","}${JSON.stringify(mod)}:{`;
    firstModule = false;
    let firstTable = true;
    for (const table of tablesOf(mod)) {
      yield `${firstTable ? "" : ","}${JSON.stringify(table.name)}:[`;
      firstTable = false;
      const columns = columnsOf(table, fieldsOf(table));
      let firstRow = true;
      for await (const row of tableRows(ctx, table, columns, range)) {
        yield `${firstRow ? "" : ","}${JSON.stringify(row)}`;
        firstRow = false;
      }
      yield "]";
    }
    yield "}";
  }
  yield "}}";
}

async function* csvChunks(
  ctx: Ctx,
  table: ExportTable,
  range: { from?: string; to?: string },
): AsyncGenerator<string> {
  const columns = columnsOf(table, fieldsOf(table));
  yield CSV_BOM + csvLine(columns.map((c) => c.key));
  for await (const row of tableRows(ctx, table, columns, range)) yield csvLine(columns.map((c) => row[c.key]));
}

function toStream(chunks: AsyncGenerator<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}

/**
 * Starts an export of the caller's own data. Validates the request, writes the audit entry, and returns
 * a stream; rows are read only as the client consumes it.
 */
export async function buildExport(ctx: Ctx, raw: ExportInput, now: Date = new Date()): Promise<ExportResult> {
  const input = exportInputSchema.parse(raw);
  const range = { from: input.from, to: input.to };
  const span = `${input.from ?? "all"}${input.from ? `-${input.to}` : ""}`;

  let table: ExportTable | undefined;
  if (input.format === "csv") {
    table = (input.table ? findTable(input.table) : undefined) ?? tablesOf(input.modules[0]!)[0];
  }

  await db.$transaction((tx) =>
    writeAudit(tx, {
      userId: ctx.userId,
      entity: "export",
      action: "create",
      after: { format: input.format, modules: input.modules, table: table?.name ?? null, from: input.from ?? null, to: input.to ?? null },
      actor: "user",
    }),
  );

  if (table) {
    return {
      filename: `pulse-${table.name}-${span}.csv`,
      contentType: "text/csv; charset=utf-8",
      stream: toStream(csvChunks(ctx, table, range)),
    };
  }
  // Keep the registry's module order so the document is stable.
  const order = [...new Set(EXPORT_TABLES.map((t) => t.module))].filter((m) => input.modules.includes(m));
  const name = order.length === 1 ? order[0] : order.length === new Set(EXPORT_TABLES.map((t) => t.module)).size ? "all" : "selection";
  return {
    filename: `pulse-${name}-${span}.json`,
    contentType: "application/json; charset=utf-8",
    stream: toStream(jsonChunks(ctx, order, range, now)),
  };
}
