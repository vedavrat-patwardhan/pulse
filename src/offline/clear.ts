import Dexie from "dexie";

/** Best effort: drop this device's offline queue and PULSE caches before signing out (shared devices). */
export async function clearLocalData(): Promise<void> {
  try {
    await Dexie.delete("pulse");
  } catch {
    // ignore: the Clear-Site-Data header on sign-out is the backstop
  }
  try {
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("pulse-")).map((k) => caches.delete(k)));
    }
  } catch {
    // ignore
  }
}
