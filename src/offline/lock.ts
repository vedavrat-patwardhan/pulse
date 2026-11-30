const LOCK_NAME = "pulse-sync";
const LEASE_KEY = "pulse-sync-lease";
const LEASE_MS = 60_000;

/**
 * Runs `fn` only if no other tab is syncing (single flight across tabs). Uses Web Locks when present,
 * otherwise a localStorage lease that expires on its own if a tab dies mid-sync. Returns undefined
 * when another tab holds the lock.
 */
export async function withSyncLock<T>(fn: () => Promise<T>): Promise<T | undefined> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => (lock ? fn() : undefined));
  }
  return withLease(fn);
}

async function withLease<T>(fn: () => Promise<T>): Promise<T | undefined> {
  const me = Math.random().toString(36).slice(2);
  try {
    const held = JSON.parse(localStorage.getItem(LEASE_KEY) ?? "null") as { holder: string; until: number } | null;
    if (held && held.until > Date.now()) return undefined;
    localStorage.setItem(LEASE_KEY, JSON.stringify({ holder: me, until: Date.now() + LEASE_MS }));
    // Re-read to lose gracefully when two tabs wrote in the same tick.
    const check = JSON.parse(localStorage.getItem(LEASE_KEY) ?? "null") as { holder: string } | null;
    if (check?.holder !== me) return undefined;
  } catch {
    return fn(); // no localStorage: best effort, the server is idempotent anyway
  }
  try {
    return await fn();
  } finally {
    try {
      const cur = JSON.parse(localStorage.getItem(LEASE_KEY) ?? "null") as { holder: string } | null;
      if (cur?.holder === me) localStorage.removeItem(LEASE_KEY);
    } catch {
      // ignore
    }
  }
}
