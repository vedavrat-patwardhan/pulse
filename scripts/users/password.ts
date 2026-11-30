/**
 * Sets a new password for an existing user.
 *
 *   pnpm user:password <email>
 *
 * The password is typed at a hidden prompt, never passed via argv/env.
 */
import { adminClient, fail, findAuthUserId, loadEnv, normalizeEmail, prismaClient, promptNewPassword } from "./_shared";

async function main() {
  const email = normalizeEmail(process.argv[2], "pnpm user:password <email>");
  loadEnv();
  const password = await promptNewPassword();
  const admin = adminClient();
  const prisma = prismaClient();
  try {
    const userId = await findAuthUserId(prisma, email);
    if (!userId) fail(`No user with email ${email}.`);
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) fail(`Could not update password: ${error.message}`);
    console.log(`Password updated for ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Failed.");
  process.exit(1);
});
