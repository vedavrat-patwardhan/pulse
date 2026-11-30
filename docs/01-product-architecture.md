# 01 — Product Architecture

PULSE: personal health & performance OS. **Plan → Execute → Record → Analyse → Improve.**

## Environment snapshot (2026-11-30)

| Item | State |
|---|---|
| Repository | Empty directory, not yet a git repo. Greenfield. |
| Node / pnpm | v22.23.1 / 10.12 (use **pnpm**) |
| Supabase CLI | Installed (`/opt/homebrew/bin/supabase`) |
| Netlify CLI | Not installed (`pnpm dlx netlify-cli` when needed) |
| Hairline UI MCP | Connected: `search_components`, `find_for_screen`, `get_component`, `get_component_source`, `get_install_command`, `list_components`, `search_icons` (263 free components, 900 icons) |

## Stack (as briefed, with refinements)

| Layer | Choice | Note |
|---|---|---|
| Framework | Next.js (App Router, latest stable), React 19, TS strict | React 19 is required by Hairline UI anyway |
| Styling | Tailwind CSS v4 + shadcn/ui theme variables | Hairline requires Tailwind v4 + shadcn tokens |
| Components | shadcn/ui primitives + selected Hairline UI components | Installed via `pnpm dlx shadcn@latest add @hairline/<name>` (copied source, not a runtime dependency) |
| Forms / validation | React Hook Form + Zod | Zod schemas shared by client, server actions, route handlers and the sync endpoint |
| Charts | Hairline charts for complete-data visuals, **Recharts** for analytics with gaps | Hairline `trend-chart` takes `number[]` (no nulls), so it can't tell missing data from zero. Recharts with `connectNulls={false}` can. |
| DB | Supabase Postgres + Prisma ORM + Prisma Migrate | |
| Auth | Supabase Auth (`@supabase/ssr`, cookie sessions) | **Open self sign-up, email + password only, no email verification** (no magic links). Supabase dashboard: "Allow new users to sign up" ON, "Confirm email" OFF. Admin scripts (`pnpm user:create` / `user:password` / `user:list`, see `docs/operations.md`) remain for creating accounts or resetting passwords; there is no email-based reset. |
| Files | Supabase Storage, **private** bucket, short-lived signed URLs | Progress photos |
| Offline | Hand-written service worker (or Serwist, see risks) + **Dexie** (IndexedDB) + an operation queue | |
| Hosting | Netlify (Next.js runtime / OpenNext adapter), scheduled functions for reminders | |
| Tests | Vitest (unit/integration), Playwright (E2E, mobile + desktop viewports, offline mode) | |

## Architecture: modular monolith

```
Browser (PWA)
 ├─ React UI (server + client components)
 ├─ Dexie (IndexedDB): read cache + pending op queue
 └─ Service worker: app-shell + static asset cache
        │  HTTPS (server actions, /api/sync, /api/v1/*)
Next.js on Netlify
 ├─ app/                  presentation (routes, layouts)
 ├─ src/modules/<domain>/ application services + domain logic + repositories
 ├─ src/lib/              cross-cutting: auth, db, time, validation, audit
 └─ Netlify scheduled fn  reminders (web push)
        │  Prisma (pooled connection)
Supabase: Postgres · Auth · Storage (private)
```

### Layers and dependency rule

`app/ (UI) → modules/*/application → modules/*/domain ← modules/*/infrastructure (Prisma repos)`

- **Domain** (`domain/`): pure TS. Status transitions, schedule shifting, macro maths, trend calculations. No React, no Prisma. Most unit tests live here.
- **Application** (`application/`): use cases (`completeActivity`, `logWater`, `shiftRemainingDay`). Each takes `ctx: { userId, tz }` and is the **only** way to mutate data. Server actions, `/api/sync` and `/api/v1` all call into these.
- **Infrastructure** (`infrastructure/`): Prisma repositories. Every query is scoped by `userId`.
- **UI**: renders and dispatches. No business rules in components.

### Folder layout

```
src/
  app/
    (auth)/login, (auth)/onboarding
    (app)/today, plan, train, nutrition, insights, me/...
    api/sync/route.ts            offline op ingestion
    api/v1/health/*/route.ts     read-only token API
    manifest.ts                  (service worker: public/sw.js)
  modules/
    profile/ routine/ day/ (daily plan + activities) training/ exercise-library/
    nutrition/ food-db/ hydration/ sleep/ recovery/ (check-in + pain)
    metrics/ (health metrics + measurements + photos) assessments/
    analytics/ reports/ notifications/ export/ api-access/ sync/
      each: domain/ application/ infrastructure/ schemas.ts index.ts
  components/
    ui/          shadcn + Hairline sources (installed by the CLI)
    pulse/       PULSE compositions (ActivityRow, DayTimeline, RestTimer, BodyMap…)
  lib/ auth.ts db.ts time.ts audit.ts errors.ts env.ts
  offline/ db.ts (Dexie) queue.ts sync-client.ts
prisma/ schema.prisma migrations/ seed/ (app defaults)
        Prisma Migrate is the ONLY migration system. RLS policies, the auth.users FK
        and storage policies are hand-added SQL inside Prisma migrations.
supabase/ config.toml (local stack only; no supabase/migrations)
tests/ unit/ integration/ e2e/
docs/
```

## Cross-cutting decisions

### Authorisation
- Prisma connects with a server-only role that **bypasses RLS**. So ownership is enforced in the application layer: every use case gets `userId` from the verified Supabase session (`getUser()`, never trusting a client-sent id) and every repository method filters on it.
- RLS is still turned on for all tables (deny by default, `auth.uid() = user_id` policies) as defence in depth, in case supabase-js is ever used from the browser. Storage policies restrict photo objects to `photos/{userId}/…`.
- An integration test suite creates two users and checks that user B can't read or modify any of user A's records through any service, the sync endpoint or the API.

### Time and timezones
- **Instants** (actual start/end, logged-at, created/updated): `timestamptz`, stored in UTC.
- **Local schedule** (template and planned times): `localDate` (`date`) + `startMinute`/`endMinute` (minutes since local midnight, int), interpreted in `UserSettings.timezone` (default `Asia/Kolkata`). A planned 05:40 never becomes a UTC instant until it's displayed or compared.
- One `src/lib/time.ts` module (built on `@date-fns/tz`) owns conversions: `localDayBounds(date, tz)`, `plannedToInstant(date, minute, tz)`, `todayIn(tz)`. Nothing else calls `new Date()` for day logic.
- Days that cross midnight (sleep) belong to the **wake date** for sleep and to the **plan date** for activities.

### Units
Canonical storage in metric (kg, cm, ml, g, kcal, km, seconds). Every measurement row also stores `unit` as entered and `value` as entered. Display preference lives in `UserSettings` (waist in inches is supported). Conversions live in one place.

### Audit
`AuditLog` rows are written by application services for important changes: profile and targets, edits to past logs (timestamps, weights, measurements), deletions, API token lifecycle, conflict resolutions. They store before/after JSON diffs. Not for every water tap.

### Validation
Zod at every boundary: form submit, server action, `/api/sync` op payloads, `/api/v1` query params, env vars (`src/lib/env.ts` fails the build if secrets are missing). Postgres CHECK constraints back up the critical invariants (non-negative quantities, `end >= start`, enum values).

### Offline sync (summary; full spec in Phase 7)
- Every record created on the client gets a **client-generated UUID**, which becomes the primary key. That makes creates idempotent.
- Writes go into a Dexie `ops` table: `{ opId, entity, entityId, kind: create|update|delete, payload, baseVersion, createdAt, attempts, status }`. The UI updates from Dexie right away.
- Foreground sync runs on app focus, on `online`, after each enqueue (debounced) and on an interval while visible. Background Sync is an optional extra, never relied on.
- `/api/sync` applies ops in order, in a transaction per op, and records each `opId` in `SyncMetadata` (a replayed op returns the stored result).
- Conflicts:
  - **Append-only logs** (water, sets, meal entries, metrics, pain): can't conflict.
  - **Editable records**: each row has a `version` int. An update carrying a stale `baseVersion` doesn't overwrite. The server keeps the current row, stores the rejected client payload in `SyncConflict`, and the UI shows a "1 conflict to review" chip where you can keep either version.
  - **Deletes are soft** (`deletedAt`), so nothing a user entered is lost by sync.
- Status shown in the UI: Synced · Pending (n) · Offline · Sync failed (retry), plus the last successful sync time.

### API (`/api/v1`, read-only)
Personal access tokens: `pulse_pat_<random>`. Only a SHA-256 hash and a prefix are stored, with scopes (`read:summary`, `read:training`…), expiry, `lastUsedAt` and revocation. Rate limiting uses a Postgres fixed-window counter (no extra infrastructure), with an option to move to Upstash later. Every call is written to `ApiAccessLog`. Docs live as an OpenAPI file plus a page in Settings.

### AI readiness (no AI in v1)
Clean, typed, unit-explicit data, plus a daily aggregate table (`DailySummary`, recomputed on write) and the read API. That's what a future AI feature needs. No placeholder chat UI.

## Health-safety guardrails (product-level)
- A "not medical advice" note at onboarding and on the pain, metrics and assessment screens.
- Pain rules (domain logic, unit-tested): same area logged at ≥3 times in 7 days, intensity rising across 3 entries, intensity ≥7, or "affects movement" = yes → a calm banner suggesting a professional assessment and lighter training for that area. No diagnosis.
- Running progression suggestions are capped (≤10% weekly volume increase, run-walk first). Assessments are submaximal only.
- Breathing library defaults to gentle practices. No breath-retention exercises are seeded as defaults.
- Trends need a minimum window (for example a 7-day rolling average for weight) before they're labelled "trend".
