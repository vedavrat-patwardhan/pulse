import type { Prisma, Vacation } from "@/generated/prisma/client";
import { fromDbDate, toDbDate } from "@/lib/local-date";

/** Every function filters on `userId`; soft-deleted rows are excluded. */
type Client = Prisma.TransactionClient;

/** A vacation with its dates as "YYYY-MM-DD" strings (what the rest of the app works with). */
export type VacationView = Omit<Vacation, "startDate" | "endDate"> & { startDate: string; endDate: string };

export function toView(row: Vacation): VacationView {
  return { ...row, startDate: fromDbDate(row.startDate), endDate: fromDbDate(row.endDate) };
}

export async function listLive(client: Client, userId: string): Promise<VacationView[]> {
  const rows = await client.vacation.findMany({
    where: { userId, deletedAt: null },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
  });
  return rows.map(toView);
}

export async function findLive(client: Client, userId: string, id: string): Promise<VacationView | null> {
  const row = await client.vacation.findFirst({ where: { id, userId, deletedAt: null } });
  return row ? toView(row) : null;
}

/** Vacations that touch [from, to], inclusive. */
export async function listInRange(client: Client, userId: string, from: string, to: string): Promise<VacationView[]> {
  const rows = await client.vacation.findMany({
    where: { userId, deletedAt: null, startDate: { lte: toDbDate(to) }, endDate: { gte: toDbDate(from) } },
    orderBy: { startDate: "asc" },
  });
  return rows.map(toView);
}

/** Serialises vacation writes per user so overlap checks can't race. */
export async function lockUserVacations(client: Client, userId: string): Promise<void> {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"vacation:" + userId}))`;
}
