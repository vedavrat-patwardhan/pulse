import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { ExportTable } from "../domain/registry";

type Row = Record<string, unknown>;
type Delegate = { findMany(args: object): Promise<Row[]> };

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function scalarFields(model: string): Record<string, string> {
  const e = (Prisma as unknown as Record<string, Record<string, string> | undefined>)[`${model}ScalarFieldEnum`];
  if (!e) throw new Error(`Unknown model ${model}.`);
  return e;
}

/** Stored column names of the table's model, straight from the generated client. */
export function fieldsOf(table: ExportTable): string[] {
  return Object.values(scalarFields(table.model));
}

/** Whether rows of this table are soft-deleted (and so must be filtered). */
export function isSoftDeleted(table: ExportTable): boolean {
  return "deletedAt" in scalarFields(table.model);
}

export async function fetchPage(
  table: ExportTable,
  where: object,
  skip: number,
  take: number,
): Promise<Row[]> {
  const delegate = (db as unknown as Record<string, Delegate>)[lowerFirst(table.model)];
  if (!delegate) throw new Error(`No delegate for ${table.model}.`);
  return delegate.findMany({ where, orderBy: table.orderBy ?? [{ id: "asc" }], skip, take });
}
