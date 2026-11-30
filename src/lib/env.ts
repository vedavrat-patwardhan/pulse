import { z } from "zod";

// Env is validated lazily, on first use, so importing this module during
// `next build` without variables does not crash. Errors name the missing vars
// but never include their values.

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.url().optional(),
});

const serverSchema = z.object({
  DATABASE_URL: z.string().min(1),
  // Only needed by Prisma CLI (migrations); the app runtime uses DATABASE_URL.
  DIRECT_URL: z.string().min(1).optional(),
  // Server-only admin key (sb_secret_...). Needed only for admin/auth.admin calls.
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

function parse<T extends z.ZodType>(schema: T, raw: unknown, label: string): z.infer<T> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((i) => String(i.path[0] ?? "?")))];
    throw new Error(
      `Invalid or missing ${label} environment variable(s): ${names.join(", ")}. See .env.example.`,
    );
  }
  return result.data;
}

let publicEnv: PublicEnv | undefined;
let serverEnv: ServerEnv | undefined;

/** Safe in the browser: NEXT_PUBLIC_* must be referenced literally so Next can inline them. */
export function getPublicEnv(): PublicEnv {
  publicEnv ??= parse(
    publicSchema,
    {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
    },
    "public",
  );
  return publicEnv;
}

/** Server only. Throws if called in the browser. */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in the browser.");
  }
  serverEnv ??= parse(
    serverSchema,
    {
      DATABASE_URL: process.env.DATABASE_URL,
      DIRECT_URL: process.env.DIRECT_URL || undefined,
      SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || undefined,
    },
    "server",
  );
  return serverEnv;
}

/** The Supabase secret key, required for admin calls only. */
export function requireSecretKey(): string {
  const key = getServerEnv().SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Missing server environment variable: SUPABASE_SECRET_KEY.");
  return key;
}

const vapidSchema = z.object({
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(1),
  VAPID_PRIVATE_KEY: z.string().min(1),
  // A mailto: or https: URL identifying the sender to push services.
  VAPID_SUBJECT: z.string().min(1),
});
export type VapidEnv = z.infer<typeof vapidSchema>;

let vapidEnv: VapidEnv | undefined;

/** Web Push keys. Lazy and separate from getServerEnv so the rest of the app runs without them. */
export function getVapidEnv(): VapidEnv {
  if (typeof window !== "undefined") throw new Error("getVapidEnv() must not be called in the browser.");
  vapidEnv ??= parse(
    vapidSchema,
    {
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
      VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    },
    "web push",
  );
  return vapidEnv;
}

/** Shared secret for the internal reminder tick. Server only; never log it. */
export function getCronSecret(): string {
  if (typeof window !== "undefined") throw new Error("getCronSecret() must not be called in the browser.");
  return parse(z.object({ CRON_SECRET: z.string().min(16) }), { CRON_SECRET: process.env.CRON_SECRET }, "cron").CRON_SECRET;
}

/**
 * Anthropic API key for Tempo (the in-app assistant). Server only; never log it. Returns null when it is
 * not configured, so the app runs without it and the UI says Tempo isn't set up yet.
 */
export function getAnthropicKey(): string | null {
  if (typeof window !== "undefined") throw new Error("getAnthropicKey() must not be called in the browser.");
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  return key ? key : null;
}
