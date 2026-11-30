/**
 * App-default reference data (NOT personal data): exercise library and food database.
 * Idempotent: rows are upserted by `slug`, with user_id NULL. Run with `pnpm db:seed`.
 * Each defaults module exports `seed(prisma)`; the training and nutrition modules own their files.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // optional
  }
}

type SeedModule = { seed: (prisma: PrismaClient) => Promise<string> };
const MODULES = ["./defaults/exercises", "./defaults/foods"];

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DIRECT_URL or DATABASE_URL must be set");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    for (const path of MODULES) {
      const mod = (await import(path)) as SeedModule;
      console.log(await mod.seed(prisma));
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
