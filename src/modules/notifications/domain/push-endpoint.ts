const EXACT_HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com"]);
const HOST_SUFFIXES = [".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com"];

/** Only real browser push services: https, no credentials/port, host on the allowlist (blocks SSRF via web-push). */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return EXACT_HOSTS.has(host) || HOST_SUFFIXES.some((s) => host.endsWith(s) && host.length > s.length);
}

export const MAX_SUBSCRIPTIONS_PER_USER = 10;
export const MAX_SUBSCRIPTION_FAILURES = 5;
export const TEST_NOTIFICATION_LIMIT = 3;
export const TEST_NOTIFICATION_WINDOW_MS = 10 * 60_000;
