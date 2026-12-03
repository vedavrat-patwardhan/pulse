import type { Prisma } from "@/generated/prisma/client";

/** Every function takes `userId` and always filters on it. */
type Client = Prisma.TransactionClient;

export function findSettings(client: Client, userId: string) {
  return client.userSettings.findUnique({ where: { userId } });
}

export function findProfileState(client: Client, userId: string) {
  return client.userProfile.findUnique({
    where: { id: userId },
    select: { id: true, onboardedAt: true, settings: { select: { timezone: true } } },
  });
}

/** Idempotent and race-safe (ON CONFLICT DO NOTHING). */
export async function createProfileAndSettings(client: Client, userId: string) {
  await client.userProfile.createMany({ data: [{ id: userId }], skipDuplicates: true });
  await client.userSettings.createMany({ data: [{ userId }], skipDuplicates: true });
}

/** Compare-and-set on version; returns the number of rows changed (0 or 1). */
export async function updateSettingsIfVersion(
  client: Client,
  userId: string,
  baseVersion: number,
  data: Prisma.UserSettingsUpdateManyMutationInput,
) {
  const res = await client.userSettings.updateMany({
    where: { userId, version: baseVersion },
    data: { ...data, version: { increment: 1 } },
  });
  return res.count;
}
