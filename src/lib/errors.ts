/** Thrown when an update carries a stale `baseVersion` (optimistic concurrency). */
export class ConflictError extends Error {
  readonly code = "CONFLICT" as const;
  constructor(
    readonly entity: string,
    readonly entityId: string,
    readonly currentVersion: number,
  ) {
    super(`${entity} ${entityId} was changed elsewhere (current version ${currentVersion}).`);
    this.name = "ConflictError";
  }
}

export class NotFoundError extends Error {
  readonly code = "NOT_FOUND" as const;
  constructor(readonly entity: string) {
    super(`${entity} not found.`);
    this.name = "NotFoundError";
  }
}

/** A state-machine action that is not allowed from the activity's current status. */
export class InvalidTransitionError extends Error {
  readonly code = "INVALID_TRANSITION" as const;
  constructor(
    readonly action: string,
    readonly from: string,
  ) {
    super(`Can't ${action} an activity that is ${from.replace("_", " ")}.`);
    this.name = "InvalidTransitionError";
  }
}

/** Input that parsed fine but breaks a business rule (for example end before start). */
export class InvalidInputError extends Error {
  readonly code = "INVALID_INPUT" as const;
  constructor(message: string) {
    super(message);
    this.name = "InvalidInputError";
  }
}

/** Prisma unique-constraint violation (duck-typed so this file stays dependency-free). */
export function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

/**
 * A unique violation on a client-supplied id means the id already belongs to someone else (our own
 * rows are found first and replayed idempotently), so it is "not found" for this caller, never a 500
 * or an endless client retry. Any other error passes through unchanged.
 */
export function mapDbError(err: unknown): unknown {
  return isUniqueViolation(err) ? new NotFoundError("Item") : err;
}
