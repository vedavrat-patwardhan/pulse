/** Per-request context every application use case receives. `userId` comes from the verified session. */
export type Ctx = { userId: string; tz: string };
