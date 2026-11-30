/** Food-search query normalisation: spelling variants -> canonical tokens, filler words dropped. Pure. */

/** canonical -> every spelling that should match it (the canonical itself is always included). */
const GROUPS: Record<string, string[]> = {
  sabzi: ["sabji", "subzi", "subji", "sabjee", "sabzi"],
  roti: ["chapathi", "chapati", "chapatti", "phulka", "fulka"],
  paratha: ["parantha", "prantha"],
  dal: ["daal", "dhal"],
  curd: ["dahi", "yoghurt", "yogurt"],
  bhaji: [],
  aloo: ["alu", "potato"],
  gobi: ["gobhi", "cauliflower"],
  paneer: ["panir"],
  chana: ["channa", "chole"],
  rajma: ["kidney bean"],
  idli: ["idly"],
  dosa: ["dosai"],
  upma: ["uppit"],
  poha: ["pohe"],
};

const PHRASES: [RegExp, string][] = [
  [/\bkidney beans?\b/g, "rajma"],
  [/\bhome ?made\b/g, " "],
];

const PLURALS: Record<string, string> = { rotis: "roti", chapatis: "chapati", dosas: "dosa", idlis: "idli", eggs: "egg", parathas: "paratha" };

const FILLERS = new Set(["wheat", "plain", "some", "a", "an", "of", "with", "and", "the", "piece", "pieces", "bowl", "plate", "katori", "cup"]);

const CANONICAL = new Map<string, string>();
for (const [canon, alts] of Object.entries(GROUPS)) {
  CANONICAL.set(canon, canon);
  for (const alt of alts) CANONICAL.set(alt, canon);
}

/** Lowercase, strip punctuation, collapse spaces. */
export function cleanQuery(q: string): string {
  let s = q.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ");
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  return s.replace(/\s+/g, " ").trim();
}

/** Canonical search tokens for a query (deduplicated, in order). Fillers/numbers drop only when something remains. */
export function canonicalTokens(q: string): string[] {
  const raw = cleanQuery(q)
    .split(" ")
    .filter(Boolean)
    .map((t) => PLURALS[t] ?? t)
    .map((t) => CANONICAL.get(t) ?? t);
  const kept = raw.filter((t) => !FILLERS.has(t) && !/^\d+$/.test(t));
  return [...new Set(kept.length > 0 ? kept : raw)];
}

/** Every spelling to try for a canonical token (canonical first). */
export function tokenVariants(token: string): string[] {
  return [token, ...(GROUPS[token] ?? [])];
}

/** Does the lowercase haystack contain the token (or any of its variants)? */
export function haystackHasToken(haystack: string, token: string): boolean {
  return tokenVariants(token).some((v) => haystack.includes(v));
}
