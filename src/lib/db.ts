import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getServerEnv } from "@/lib/env";

function createClient(): PrismaClient {
  // `pgbouncer=true` is a Prisma-engine flag the pg driver does not understand.
  const url = new URL(getServerEnv().DATABASE_URL);
  url.searchParams.delete("pgbouncer");
  const adapter = new PrismaPg({ connectionString: url.toString() });
  return new PrismaClient({ adapter });
}

const globalForDb = globalThis as unknown as { __pulseDb?: PrismaClient };

function getDb(): PrismaClient {
  globalForDb.__pulseDb ??= createClient();
  return globalForDb.__pulseDb;
}

/**
 * Lazy proxy: no connection (and no env validation) happens until first use,
 * so importing this during `next build` is safe. The instance is a global
 * singleton so dev hot reloads don't leak pools.
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getDb();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
