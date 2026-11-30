"use server";

import { runAction } from "@/lib/run-action";
import { createToken, revokeToken, rotateToken, type CreateTokenInput, type TokenRefInput } from "@/modules/api-access";

const PATHS = ["/me/api"] as const;

/** Returns the secret exactly once, in this response. It is never stored or readable again. */
export async function createTokenAction(input: CreateTokenInput) {
  return runAction(PATHS, (ctx) => createToken(ctx, input));
}

export async function revokeTokenAction(input: TokenRefInput) {
  return runAction(PATHS, (ctx) => revokeToken(ctx, input));
}

export async function rotateTokenAction(input: TokenRefInput) {
  return runAction(PATHS, (ctx) => rotateToken(ctx, input));
}
