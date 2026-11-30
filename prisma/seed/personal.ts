/**
 * Pre-fills an existing user's profile/settings/metrics from the gitignored
 * `prisma/seed/personal.local.json` (see personal.example.json for the shape).
 * It does NOT set `onboardedAt`, so onboarding still runs, pre-filled.
 *
 *   pnpm db:seed:personal you@example.com
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { applyOnboardingData } from "../../src/modules/onboarding/infrastructure/apply-onboarding";
import { createProfileAndSettings } from "../../src/modules/profile/infrastructure/settings-repository";
import { onboardingPartialSchema } from "../../src/modules/onboarding/schemas";

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error("Usage: pnpm db:seed:personal <email>");

  for (const file of [".env.local", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // not present
    }
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (.env.local).");

  const file = resolve(process.cwd(), "prisma/seed/personal.local.json");
  if (!existsSync(file)) {
    throw new Error("prisma/seed/personal.local.json not found. Copy personal.example.json and edit it.");
  }
  const data = onboardingPartialSchema.parse(JSON.parse(readFileSync(file, "utf8")));

  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.delete("pgbouncer");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
  try {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM auth.users WHERE lower(email) = lower(${email}) LIMIT 1`;
    const userId = rows[0]?.id;
    if (!userId) throw new Error(`No user with email ${email}. Sign up in the app first.`);

    await prisma.$transaction(async (tx) => {
      await createProfileAndSettings(tx, userId);
      await applyOnboardingData(tx, userId, data, {
        source: "onboarding-seed",
        markOnboarded: false,
        createDefaultTemplates: false,
        now: new Date(),
      });
    });
    console.log(`Pre-filled onboarding data for ${email}. Onboarding itself is still pending.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
