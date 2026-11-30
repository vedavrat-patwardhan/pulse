/** Returns `next` only if it is a same-origin relative path; otherwise `fallback`. */
export function safeNextPath(next: string | null | undefined, fallback = "/today"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  // Reject control characters and anything that resolves to another origin.
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const base = "http://pulse.invalid";
    const url = new URL(next, base);
    if (url.origin !== base) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
