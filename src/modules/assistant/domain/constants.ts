// Tempo constants. Pure: shared by the server use cases and (types only) the client.

export const TEMPO_MODEL = "claude-opus-5-5";
/** Beta header for server-side refusal fallbacks (`fallbacks: "default"`). */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";
export const MAX_TOKENS = 4096;
export const EFFORT = "medium" as const;
/** Model round-trips that may end in tool calls within one user message. */
export const MAX_TOOL_ITERATIONS = 8;

export const MAX_MESSAGE_CHARS = 4000;
export const MAX_IMAGES = 3;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_BODY_BYTES = 12 * 1024 * 1024;
export const IMAGE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMediaType = (typeof IMAGE_MEDIA_TYPES)[number];

export const DAILY_MESSAGE_LIMIT = 60;
export const DAILY_IMAGE_LIMIT = 20;

/** A conversation idle for longer than this is not continued: the next message starts a new one. */
export const CONVERSATION_IDLE_MS = 12 * 3_600_000;
/** Stored conversations (and their Anthropic files) are purged this long after the last message. */
export const CONVERSATION_RETENTION_MS = 7 * 86_400_000;
/** A conversation with this many stored messages rolls over into a new one (with a local summary). */
export const MAX_CONVERSATION_MESSAGES = 40;
/** Files API files also expire on their own, a day after the purge would have removed them. */
export const FILE_EXPIRES_IN_SECONDS = 8 * 86_400;

/** How long an action can be undone. The receipt's drain ring uses the same window. */
export const UNDO_WINDOW_MS = 60 * 60_000;

export const PURGE_SAMPLE_RATE = 0.01;
