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
