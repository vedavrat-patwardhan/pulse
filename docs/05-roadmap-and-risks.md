# 05 — Roadmap, Technical Decisions & Risks

## Phases and exit criteria

Each phase ends with passing tests, a commit, and a Netlify preview deploy. "Done" means the behaviour works, not that the screen exists.

| Phase | Scope | Exit criteria (verified) |
|---|---|---|
| **2 Foundation** | Next.js + TS strict + Tailwind v4 + shadcn init + PULSE tokens; Hairline batch 1; app shell (sidebar / bottom tabs); Supabase Auth (login, session middleware); Prisma schema v1 (identity, settings, routine, plan, activity, audit, sync tables) + migration + RLS SQL; env validation; manifest + icons + minimal SW (app shell); error/loading boundaries; Vitest + Playwright wired; Netlify deploy | Sign in/out works on the preview URL (self sign-up with email + password); unauthenticated routes redirect; two-user isolation test passes; Lighthouse "installable"; e2e smoke on mobile + desktop viewports |
| **3 Core day** | Onboarding (6 steps, pre-filled suggestions); routine templates + recurrence resolution; daily plan generation; Today screen; activity state machine; actual vs planned; time correction; shift-remaining-day engine with preview/undo; quick-log row (water stub → real in P4); Plan week calendar | Unit tests: state transitions, duration maths (incl. pause, midnight crossing, IST), template resolution priority, shift engine (fixed items, overlap-free, no silent deletion). E2E: morning flow J1 (without workout) |
| **4 Fitness & nutrition** | Exercise library seed; 16-week programme seed (as editable templates); session templates; active gym workout with set logging, previous performance, PRs, rest timer; run session + interval timer; mobility/breathwork sessions; food DB seed (Indian staples) + servings; meal logging, search, recent/favourites, saved meals, recipes; water (liquid-log + chips) | Macro totals and recipe maths unit-tested; PR detection tested; E2E: log a full workout, log a repeat meal in ≤3 taps, water one-tap |
| **5 Health & recovery** | Sleep log + consistency; daily check-in; pain log + body map + warning rules; health metrics; measurements; progress photos (private storage, signed URLs, EXIF strip); steps | Pain rule tests; storage policy test (other user can't fetch object); missing-vs-zero handling in metric queries |
| **6 Analytics** | DailySummary aggregation; Insights ranges; charts; heatmap; assessments (baseline + wk 4/8/12/16) with comparisons; weekly + monthly reports | Aggregation tests against fixtures (gaps, partial days, target history); trend-gating tests |
| **7 Offline & integrations** | Dexie cache + op queue for all logging use cases; `/api/sync` with idempotency + version conflicts + SyncConflict UI; full SW caching strategy; reminders (Web Push + Netlify scheduled function, quiet hours); CSV/JSON export (full, per module, ranges); `/api/v1` read-only + tokens + rate limit + access log + OpenAPI | Queue/sync/conflict unit + integration tests; E2E offline (Playwright `context.setOffline`) log → reconnect → server has exactly one copy; export round-trip test; API auth/scope/rate-limit tests |
| **8 Production** | Security review, query/index review, perf (bundle, LCP on mid-range Android), a11y audit (axe in e2e), responsive QA, PWA install test (Android Chrome, iOS Safari, desktop Chrome), backup/restore runbook | Checklist in `docs/production-readiness.md` all ticked with evidence |

> Note on order: offline is listed in Phase 7 as the brief requests, but its **foundations land in Phase 2–3** — client-generated UUIDs, `version`/`deletedAt` columns, `SyncMetadata`, and all mutations routed through application services. That makes Phase 7 additive rather than a rewrite.

## First Hairline UI install (Phase 2 batch)

After `pnpm dlx shadcn@latest init`:

```bash
pnpm dlx shadcn@latest add @hairline/sidebar @hairline/page-header @hairline/button @hairline/input @hairline/select @hairline/switch @hairline/segmented-control @hairline/tabs @hairline/sheet @hairline/dialog @hairline/badge @hairline/status-capsule @hairline/skeleton @hairline/empty-state @hairline/alert @hairline/toast-stack @hairline/steps-form @hairline/time-picker @hairline/date-picker @hairline/timezone-picker @hairline/number-roll
```

Later batches (added in the phase that first needs them, so nothing sits unused):
- P3: `activity-rings`, `week-calendar`, `sortable-list`, `swipe-actions`, `inline-edit`, `stepper-input`, `wheel-picker`
- P4: `liquid-log`, `dot-meter`, `search-input`, `combobox`, `progress`
- P5: `rating-input`, `drop-zone`, `image-compare`, `date-range-picker`
- P6: `trend-chart`, `steps-chart`, `compare-bars`, `activity-heatmap`, `sparkline`
- P7: `settings-form`, `api-keys`

All free MIT items (`@hairline/*`); no `@hairline-pro` blocks.

## Key technical decisions (made, documented)

1. **Charts: Hairline + Recharts.** Brief says Recharts; Hairline charts are richer but take dense `number[]` without nulls. Rule: Hairline for complete series (steps vs goal, weekly comparisons, heatmaps); Recharts wherever gaps must render as gaps.
2. **Authorisation in the app layer**, RLS as backstop (Prisma bypasses RLS).
3. **Local schedule as (date, minute)**; instants as `timestamptz`.
4. **"Rescheduled" is a badge + event history**, not a terminal status, so a rescheduled activity can still be completed.
5. **Client UUIDv7 keys** for offline-creatable entities; idempotent sync via `opId`.
6. **Version-based conflict detection** with recoverable conflict records; append-only logs never conflict; soft deletes.
7. **Macro snapshots on MealEntry** so history is immutable when foods are edited.
8. **Personal data only via onboarding**; optional gitignored local fixture for pre-fill.
9. **Postgres-backed rate limiter** (no new infra) for `/api/v1`.
11. **`strict: true` but `noUncheckedIndexedAccess: false`.** Vendored Hairline sources fail that extra flag (~117 sites); patching them would make registry updates painful. Our own code should still guard indexed access explicitly.
10. **Dexie** for IndexedDB (small, mature, good TS types) rather than raw `idb`.
12. **Auth: open self sign-up, email + password, no email verification.** No magic links. Supabase: sign-ups ON, "Confirm email" OFF, so `signUp` returns a session immediately. Trade-off: anyone with the URL can register; per-user data isolation (app-layer authorisation + RLS) keeps accounts separate. An optional invite code is a possible later addition. Admin scripts (`user:create`, `user:password`, `user:list`) remain for creating accounts or resetting passwords (there is no email-based reset).

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Service worker tooling on current Next.js** — Serwist's Next plugin historically needs webpack; Next's default bundler is Turbopack | PWA build friction | Start with a hand-written `public/sw.js` (app-shell + runtime caching, ~150 lines, versioned) — no plugin dependency. Re-evaluate Serwist if precache manifest generation becomes painful. |
| **Netlify + Next.js App Router** edge cases (middleware, ISR, server actions) | Deploy breakage | Deploy a preview in Phase 2 day 1; keep everything dynamic/authenticated (no ISR for user data); pin the Netlify Next runtime version |
| **Prisma + Supabase connection limits** on serverless | Connection exhaustion | Use Supabase pooler (transaction mode) URL for runtime, direct URL for migrations; Prisma `directUrl` |
| **Offline sync complexity** | Data loss / duplicates (the worst possible bug for this app) | Idempotent ops, versioning, soft deletes, conflict records, never-discard rule, dedicated test suite incl. replay & reorder cases |
| **iOS PWA limits** — push only for installed PWAs (16.4+), no Background Sync, storage can be evicted after inactivity | Missed reminders, cache loss | Foreground sync; reminders are a convenience; request `navigator.storage.persist()`; clear in-app messaging |
| **Food data quality / licensing** for Indian foods | Wrong macros | Seed a curated ~150-item list from public sources (IFCT 2017 published values, USDA FDC public domain), record `source` + `dataQuality`, mark estimates with ≈, user custom foods |
| **Timezone/DST bugs** | Wrong day boundaries | Single time module, property tests across midnight, IST (no DST) + a DST zone in tests |
| **Hairline components are animation-heavy** | Perf on low-end phones, bundle size | Install selectively; lazy-load chart-heavy Insights; honour reduced-motion; measure in Phase 8 |
| **Hairline expects light + dark tokens** | Visual glitches if a component reads a missing var | Define the full light token set; never add `.dark` class; spot-check each installed component |
| **Health-claims creep** | Trust / safety | Guardrail rules in domain layer with tests; copy reviewed against "no diagnosis, no guarantees" |

## Things I need from you before Phase 2

1. **Supabase project** — create one (or let me use `supabase init` + local Docker for dev first). I need `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (pooler), `DIRECT_URL`, placed in `.env.local` by you.
2. **Netlify site** — connected to a Git remote (GitHub?) for preview deploys.
3. **Git** — the folder isn't a repo yet; I'll `git init` on `main` and commit per milestone (per your rules) unless you prefer otherwise.
