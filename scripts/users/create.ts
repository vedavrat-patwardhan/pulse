/**
 * Creates an invited user (email pre-confirmed) plus their profile + settings rows.
 *
 *   pnpm user:create <email> [displayName]
 *
 * The password is typed at a hidden prompt, never passed via argv/env.
 */
import { createProfileAndSettings } from "../../src/modules/profile/infrastructure/settings-repository";
import { adminClient, fail, loadEnv, normalizeEmail, prismaClient, promptNewPassword } from "./_shared";

async function main() {
  const usage = "pnpm user:create <email> [displayName]";
  const email = normalizeEmail(process.argv[2], usage);
  const displayName = process.argv.slice(3).join(" ").trim() || undefined;

  loadEnv();
  const password = await promptNewPassword();
  const admin = adminClient();
  const prisma = prismaClient();
  try {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: displayName ? { display_name: displayName } : undefined,
    });
    if (error || !data.user) fail(`Could not create user: ${error?.message ?? "unknown error"}`);
    const userId = data.user.id;

    await prisma.$transaction(async (tx) => {
      await createProfileAndSettings(tx, userId);
      if (displayName) await tx.userProfile.update({ where: { id: userId }, data: { displayName } });
    });
    console.log(`Created ${email}. They can sign in now; onboarding runs on first login.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Failed.");
  process.exit(1);
});
