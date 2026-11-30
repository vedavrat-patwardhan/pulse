/** Lists users: email, created, last sign-in, onboarded. No secrets. */
import { loadEnv, prismaClient } from "./_shared";

type Row = { email: string | null; created_at: Date; last_sign_in_at: Date | null; onboarded_at: Date | null };

const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") : "never");

async function main() {
  loadEnv();
  const prisma = prismaClient();
  try {
    const rows = await prisma.$queryRaw<Row[]>`
      SELECT u.email, u.created_at, u.last_sign_in_at, p.onboarded_at
      FROM auth.users u
      LEFT JOIN public.user_profile p ON p.id = u.id
      ORDER BY u.created_at`;
    console.table(
      rows.map((r) => ({
        email: r.email ?? "(none)",
        created: fmt(r.created_at),
        "last sign-in": fmt(r.last_sign_in_at),
        onboarded: r.onboarded_at ? "yes" : "no",
      })),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Failed.");
  process.exit(1);
});
