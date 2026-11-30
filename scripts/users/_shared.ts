import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

export const MIN_PASSWORD_LENGTH = 10;

export function loadEnv(): void {
  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // not present
    }
  }
}

export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

export function adminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env.local.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export function prismaClient(): PrismaClient {
  if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set (.env.local).");
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.delete("pgbouncer");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
}

export function normalizeEmail(raw: string | undefined, usage: string): string {
  const email = raw?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`Usage: ${usage}`);
  return email;
}

/** Reads one line from the TTY without echoing it. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, _enc, cb) {
        if (!muted) process.stdout.write(chunk);
        cb();
      },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true; // the prompt text is already written; swallow the typed characters
  });
}

/** Prompts twice (hidden), enforces the minimum length. Never reads argv/env. */
export async function promptNewPassword(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    fail("This command needs an interactive terminal (TTY) to read the password securely.");
  }
  const first = await askHidden("New password: ");
  if (first.length < MIN_PASSWORD_LENGTH) fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  const second = await askHidden("Repeat password: ");
  if (first !== second) fail("Passwords do not match.");
  return first;
}

export async function findAuthUserId(prisma: PrismaClient, email: string): Promise<string | undefined> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM auth.users WHERE lower(email) = lower(${email}) LIMIT 1`;
  return rows[0]?.id;
}
