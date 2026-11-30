import { defineConfig } from "prisma/config";

// Prisma CLI does not read .env.local on its own. Load it explicitly (Node >= 20.12).
// Missing file is fine (CI / production inject real env vars).
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // file not present
  }
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Migrations use the session-pooler / direct connection. The app runtime
    // uses DATABASE_URL through the pg driver adapter (see src/lib/db.ts).
    // Falls back to DATABASE_URL so `prisma generate`/`validate` work without DIRECT_URL.
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
