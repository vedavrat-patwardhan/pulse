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
