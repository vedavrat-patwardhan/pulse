"use server";

import { runAction } from "@/lib/run-action";
import { resolveConflict, type ResolveConflictInput } from "@/modules/sync";

const PATHS = ["/me/sync", "/today", "/plan", "/nutrition", "/me"] as const;

export async function resolveConflictAction(input: ResolveConflictInput) {
  return runAction(PATHS, (ctx) => resolveConflict(ctx, input));
}
