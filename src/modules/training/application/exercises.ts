import type { Exercise, Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import {
  createCustomExerciseSchema,
  deleteCustomExerciseSchema,
  listExercisesSchema,
  templateIdSchema,
  updateCustomExerciseSchema,
  type CreateCustomExerciseInput,
  type DeleteCustomExerciseInput,
  type ListExercisesInput,
  type UpdateCustomExerciseInput,
} from "../schemas";
import { uuidv7 } from "uuidv7";

export type ExerciseView = Pick<
  Exercise,
  | "id" | "slug" | "name" | "kind" | "primaryMuscles" | "secondaryMuscles" | "equipment" | "loadType"
  | "isUnilateral" | "defaultRestSec" | "instructions" | "cautions" | "version"
> & { isCustom: boolean };

const SELECT = {
  id: true, slug: true, name: true, kind: true, primaryMuscles: true, secondaryMuscles: true, equipment: true,
  loadType: true, isUnilateral: true, defaultRestSec: true, instructions: true, cautions: true, version: true, userId: true,
} as const;

type Row = Pick<Exercise, keyof typeof SELECT>;
export function toExerciseView(row: Row): ExerciseView {
  const { userId, ...rest } = row;
  return { ...rest, isCustom: userId != null };
}

/** App-provided plus the user's own exercises. */
export async function listExercises(ctx: Ctx, rawInput: ListExercisesInput = {}): Promise<ExerciseView[]> {
  const input = listExercisesSchema.parse(rawInput);
  const ownerOr = { OR: [{ userId: null }, { userId: ctx.userId }] };
  const clauses: Prisma.ExerciseWhereInput[] = [ownerOr, { deletedAt: null }];
  if (input.kind) clauses.push({ kind: input.kind });
  if (input.muscle) {
    const m = input.muscle.toLowerCase();
    clauses.push({ OR: [{ primaryMuscles: { has: m } }, { secondaryMuscles: { has: m } }] });
  }
  if (input.search) {
    clauses.push({ OR: [{ name: { contains: input.search, mode: "insensitive" } }, { equipment: { contains: input.search, mode: "insensitive" } }, { primaryMuscles: { has: input.search.toLowerCase() } }, { secondaryMuscles: { has: input.search.toLowerCase() } }] });
  }
  const rows = await db.exercise.findMany({
    where: { AND: clauses },
    select: SELECT,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: input.offset,
    take: input.limit,
  });
  return rows.map(toExerciseView);
}

export async function getExercise(ctx: Ctx, rawId: string): Promise<ExerciseView> {
  const { id } = templateIdSchema.parse({ id: rawId });
  const row = await db.exercise.findFirst({
    where: { id, deletedAt: null, OR: [{ userId: null }, { userId: ctx.userId }] },
    select: SELECT,
  });
  if (!row) throw new NotFoundError("Exercise");
  return toExerciseView(row);
}

export async function createCustomExercise(ctx: Ctx, rawInput: CreateCustomExerciseInput, client: Prisma.TransactionClient = db): Promise<ExerciseView> {
  const input = createCustomExerciseSchema.parse(rawInput);
  const row = await client.exercise.create({
    data: {
      id: uuidv7(),
      userId: ctx.userId,
      name: input.name,
      kind: input.kind,
      primaryMuscles: input.primaryMuscles.map((m) => m.toLowerCase()),
      secondaryMuscles: input.secondaryMuscles.map((m) => m.toLowerCase()),
      equipment: input.equipment || null,
      loadType: input.loadType,
      isUnilateral: input.isUnilateral,
      defaultRestSec: input.defaultRestSec ?? null,
      instructions: input.instructions || null,
      cautions: input.cautions || null,
    },
    select: SELECT,
  });
  return toExerciseView(row);
}

async function loadOwn(tx: Prisma.TransactionClient, userId: string, id: string, baseVersion: number) {
  const row = await tx.exercise.findFirst({ where: { id, userId, deletedAt: null } });
  if (!row) throw new NotFoundError("Exercise"); // app-provided rows are read-only: they never match userId
  if (row.version !== baseVersion) throw new ConflictError("Exercise", id, row.version);
  return row;
}

export async function updateCustomExercise(ctx: Ctx, rawInput: UpdateCustomExerciseInput): Promise<ExerciseView> {
  const { id, baseVersion, patch } = updateCustomExerciseSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    await loadOwn(tx, ctx.userId, id, baseVersion);
    const data: Prisma.ExerciseUpdateManyMutationInput = { version: { increment: 1 } };
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.kind !== undefined) data.kind = patch.kind;
    if (patch.primaryMuscles !== undefined) data.primaryMuscles = patch.primaryMuscles.map((m) => m.toLowerCase());
    if (patch.secondaryMuscles !== undefined) data.secondaryMuscles = patch.secondaryMuscles.map((m) => m.toLowerCase());
    if (patch.equipment !== undefined) data.equipment = patch.equipment || null;
    if (patch.loadType !== undefined) data.loadType = patch.loadType;
    if (patch.isUnilateral !== undefined) data.isUnilateral = patch.isUnilateral;
    if (patch.defaultRestSec !== undefined) data.defaultRestSec = patch.defaultRestSec;
    if (patch.instructions !== undefined) data.instructions = patch.instructions || null;
    if (patch.cautions !== undefined) data.cautions = patch.cautions || null;
    const res = await tx.exercise.updateMany({ where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null }, data });
    if (res.count === 0) throw new ConflictError("Exercise", id, baseVersion + 1);
    return toExerciseView(await tx.exercise.findFirstOrThrow({ where: { id, userId: ctx.userId }, select: SELECT }));
  });
}

/** Soft delete of an own exercise (past sessions keep their reference). */
export async function deleteCustomExercise(ctx: Ctx, rawInput: DeleteCustomExerciseInput): Promise<{ id: string }> {
  const { id, baseVersion } = deleteCustomExerciseSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadOwn(tx, ctx.userId, id, baseVersion);
    const res = await tx.exercise.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("Exercise", id, baseVersion + 1);
    await writeAudit(tx, { userId: ctx.userId, entity: "exercise", entityId: id, action: "delete", before, actor: "user" });
    return { id };
  });
}

/** Throws unless every id is a visible exercise; returns them by id. */
export async function requireExercises(ctx: Ctx, ids: string[]): Promise<Map<string, ExerciseView>> {
  const unique = [...new Set(ids)];
  const rows = await db.exercise.findMany({
    where: { id: { in: unique }, deletedAt: null, OR: [{ userId: null }, { userId: ctx.userId }] },
    select: SELECT,
  });
  if (rows.length !== unique.length) throw new InvalidInputError("One of those exercises isn't available.");
  return new Map(rows.map((r) => [r.id, toExerciseView(r)]));
}
