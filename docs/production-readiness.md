# Production readiness

Status of PULSE against the Phase 8 checklist. ✅ means implemented, with a pointer to the code, migration or test that shows it. ⚠️ means a known limitation or an item to verify by hand, stated plainly.

Paths are relative to the repository root. "Test" means a file under `tests/`.

## Security

| Item | Status | Evidence |
|---|---|---|
| Supabase Data API revoked for `anon`/`authenticated` (no PostgREST access to app tables, including future tables) | ✅ | `prisma/migrations/20261201200000_revoke_data_api/migration.sql` |
| RLS enabled on every app table (defence in depth; owner policies) | ✅ | `ENABLE ROW LEVEL SECURITY` in the `security`, `body_metrics`, `training_nutrition` and `health_analytics_platform` migrations |
| Server-only data access: every read/write goes through server actions, route handlers and Prisma; ownership filtered by `userId` from the verified session | ✅ | `src/lib/auth.ts`, `src/modules/*/infrastructure`, `tests/integration/isolation.test.ts`, `api-access.test.ts` |
| Personal access tokens hashed (SHA-256, shown once, prefix only stored) | ✅ | `src/modules/api-access/domain/token.ts`, `tests/unit/api/token.test.ts` |
| Rate limits on the token API (60/min, 1000/day per token, Postgres counter) | ✅ | `src/modules/api-access/application/rate-limit.ts`, `tests/unit/api/rate-limit.test.ts` |
| Rate limiting of sign-in attempts | ⚠️ | No app-level throttle. Relies on Supabase Auth's own limits; review them in the dashboard (Authentication > Rate Limits) |
| Security headers: `X-Frame-Options`, CSP (`frame-ancestors`, `base-uri`, `form-action`, `object-src`), Referrer-Policy, nosniff, Permissions-Policy, HSTS | ✅ | `next.config.ts` |
| CSP has no `script-src` | ⚠️ | Deliberate: Next's inline scripts would need a nonce setup |
| CSRF / origin checks: sync endpoint requires JSON and same-origin; sign-out rejects cross-origin posts; server actions use Next's built-in origin check | ✅ | `src/app/api/sync/route.ts`, `src/app/auth/signout/route.ts`, `tests/unit/sync/route.test.ts` |
| Push endpoint allowlist (https, no credentials or port, known push-service hosts) blocks SSRF through `web-push` | ✅ | `src/modules/notifications/domain/push-endpoint.ts`, `tests/unit/notifications/push-endpoint.test.ts` |
| Reminder tick protected by a shared secret, compared in constant time | ✅ | `src/app/api/internal/reminders/route.ts`, `getCronSecret()` in `src/lib/env.ts` |
| Delete account (photos first, then the auth user; rows cascade) | ✅ | `src/modules/profile/application/delete-account.ts`, `tests/integration/delete-account.test.ts` |
| Shared-device clearing: sign-out clears IndexedDB, `pulse-*` caches and sends `Clear-Site-Data`; offline ops are stamped with the verified session user and quarantined on account mismatch | ✅ | `src/app/auth/signout/route.ts`, `src/offline/clear.ts`, `src/offline/session-user.tsx` |
| Secrets: server-only keys never reach the client; env validated lazily | ✅ | `src/lib/env.ts`, `.env.example` |
| Open self sign-up (anyone with the URL can register) | ⚠️ | Accepted trade-off (decision 12 in [05](05-roadmap-and-risks.md)); data is isolated per user. An invite code is a possible later addition |

## Data integrity

| Item | Status | Evidence |
|---|---|---|
| Versioned rows; stale `baseVersion` is rejected and stored as a conflict for review | ✅ | `src/modules/sync/application/apply.ts`, `conflicts.ts`, `tests/integration/sync.test.ts`, `tests/unit/sync/engine.test.ts` |
| Idempotent client ids (UUIDv7) and replay by `opId` | ✅ | `uuidv7` usage in modules, `SyncMetadata` table, `tests/integration/sync.test.ts` |
| Client-id collisions across users mapped to a safe error (P2002) | ✅ | `src/lib/errors.ts` (`mapDbError`) |
| Audit log for edits to past data, deletions, target changes, token lifecycle, exports | ✅ | `src/lib/audit.ts`, `AuditLog` model |
| Soft deletes (`deletedAt`) so sync never loses entered data | ✅ | `prisma/schema.prisma` (26 `deletedAt` columns) |
| Timezone model: instants as `timestamptz`, local schedule as `(localDate, minute)` in the user's timezone | ✅ | `src/lib/time.ts`, `tests/unit/time.test.ts`, `local-date.test.ts` |
| CHECK constraints on quantities, ranges and enums | ✅ | Security sections of the migrations |
| Offline timestamps bounded (2 min future, 48 h past) | ✅ | `src/lib/at.ts`, `tests/unit/at.test.ts` |
| Heatmap and compare-bars draw absent values as zero | ⚠️ | Hairline components take `number[]` without nulls; captions in the UI say so. Gap-aware charts use Recharts |

## Reliability

| Item | Status | Evidence |
|---|---|---|
| Offline queue in IndexedDB; UI updates immediately | ✅ | `src/offline/queue.ts`, `dexie-store.ts`, `tests/unit/sync/queue.test.ts`, `storage.test.ts` |
| Retry with exponential backoff and jitter (2 s base, 5 min cap) | ✅ | `src/offline/queue.ts` (`backoffMs`) |
| Foreground sync on focus, `online`, after enqueue and every 60 s while visible; no reliance on Background Sync | ✅ | `src/offline/client.ts` |
| Sync status and conflict visibility to the user | ✅ | `src/offline/status.ts`, `/me/sync`, `tests/unit/sync/status.test.ts` |
| Scheduled reminders (Netlify function every 5 minutes, idempotent per window, quiet hours, merged notifications) | ✅ | `netlify/functions/send-reminders.mts`, `src/modules/notifications`, `tests/unit/notifications/due.test.ts`, `tests/integration/notifications.test.ts` |
| Starting a new session while offline | ⚠️ | Not supported: it needs the server. Logging into an already open session works offline |
| Push delivery | ⚠️ | Depends on the platform and the push service. iOS only for PULSE added to the Home Screen (16.4+); the in-app fallback toast only runs while the app is open |
| Error and loading boundaries | ✅ | `src/app/error.tsx`, `global-error.tsx`, `loading.tsx`, `not-found.tsx`, `/offline` |

## Privacy

| Item | Status | Evidence |
|---|---|---|
| Progress photos in a private bucket; read through short-lived signed URLs; owner-only storage policies | ✅ | `20261201150000_health_analytics_platform` migration, `src/modules/metrics/infrastructure/photo-storage.ts` |
| EXIF and GPS stripped in the browser (re-encoded through a canvas) before upload | ✅ | `src/components/pulse/body/photo-upload.ts` |
| No personal data in logs: server logs print tags and error names/messages, not request bodies, tokens or health data; access log stores only a keyed IP hash | ✅ | `console.error` call sites in `src/`; `src/modules/api-access/application/access-log.ts`. Review when adding logging |
| App routes not indexed: `noindex` metadata and `robots.txt` disallow | ✅ | `src/app/robots.ts`, page `metadata` in `src/app/(app)` (`robots: { index: false }`); `tests/e2e/seo.spec.ts` covers the public pages |
| Data export and account deletion available to every user | ✅ | `/me/export`, `src/app/api/export/route.ts`, `tests/integration/export.test.ts` |
| Health copy avoids diagnosis and guarantees; pain rules suggest a professional | ✅ | `src/modules/recovery/domain`, `tests/unit/recovery/pain.test.ts` |

## Accessibility

| Item | Status | Evidence |
|---|---|---|
| Semantic landmarks, labels, focus and reduced-motion handling in shared components | ✅ | `src/components/`, `src/components/pulse` |
| Automated axe audit in E2E | ⚠️ | `@axe-core/playwright` is installed but no spec uses it yet, and `playwright.config.ts` lists an `a11y.spec.ts` that does not exist. Run a manual audit before wider use |
| Hairline text inputs are 36px tall (below the 44px touch-target guideline) | ⚠️ | Known limitation of the vendored component; larger controls are used for primary actions |
| Responsive layout without horizontal scroll | ✅ | `tests/e2e/shell.spec.ts` (mobile and desktop projects) |

## Performance

| Item | Status | Evidence |
|---|---|---|
| Heavy chart code loaded lazily; static assets cache-first; pages network-first with fallback | ✅ | `next/dynamic` usage in Insights, `public/sw.js` |
| Reads batched per use case; long transactions given explicit timeouts | ✅ | [06 playbook](06-engineering-playbook.md) lessons |
| Indexes on user + date access paths | ✅ | `@@index` entries in `prisma/schema.prisma` |
| Measured LCP on a mid-range Android phone | ⚠️ | Not measured yet; no budget enforced in CI |
| Run progression cap reaches about 15 min per run by week 16 | ⚠️ | Intended safety cap (≤10% weekly increase, run-walk first), `src/modules/training/domain/run.ts`; slower than some users expect |

## PWA

| Item | Status | Evidence |
|---|---|---|
| Web app manifest (standalone, icons, maskable icon, start URL `/today`) | ✅ | `src/app/manifest.ts`, `tests/e2e/pwa.spec.ts` |
| Service worker with cache versioning (`CACHE_VERSION`), old caches pruned on activate, updates applied only when the page asks (no mid-workout reload) | ✅ | `public/sw.js`, headers in `next.config.ts` |
| Offline page served without auth | ✅ | `/offline`, `tests/e2e/pwa.spec.ts` |
| Install on Android Chrome, desktop Chrome/Edge | ⚠️ | Installable by manifest and SW; verify by hand on a real device after each release |
| Install on iOS Safari (Share > Add to Home Screen) | ⚠️ | Manual; push and persistent storage only apply once installed. Storage can still be evicted after long inactivity |
| Manual step entry only | ⚠️ | No Health Connect/HealthKit import; steps are typed in |
| No email password reset | ⚠️ | Owner resets with `pnpm user:password` ([operations.md](operations.md)) |

## Testing

Counts are from the code at the time of writing; re-run to refresh.

| Suite | Count | Notes |
|---|---|---|
| Unit (`pnpm test`) | 599 tests in 56 files, all passing | Run on 2026-11-30 |
| Integration (`pnpm test:integration`) | about 159 test cases in 20 files | Counted from source, not run for this document. Needs a real database with migrations applied |
| E2E (`pnpm test:e2e`) | about 38 test cases in 9 spec files (plus the auth setup) | Counted from source, not run for this document. Mobile and desktop projects run most of them twice. Authenticated specs need `E2E_EMAIL` / `E2E_PASSWORD` |
| Lint (`pnpm lint`) | not part of the count | Run before pushing |

Gaps: no axe spec (see Accessibility); `playwright.config.ts` also references offline and export-api specs that are not in `tests/e2e` (offline behaviour is covered by unit and integration tests).

## Deployment

| Item | Status | Evidence |
|---|---|---|
| Netlify builds `main` with `pnpm build`, Node 22 | ✅ | `netlify.toml` |
| Netlify environment variables set (names only) | ⚠️ | Verify in the Netlify UI: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` |
| Scheduled function `send-reminders` (every 5 minutes) active on the published deploy | ⚠️ | Check Netlify > Functions; it runs only on published deploys and needs `CRON_SECRET` |
| Migrations applied to production before the release that needs them | ⚠️ | Manual step: `./node_modules/.bin/prisma migrate deploy` ([operations.md](operations.md)); the Netlify build does not run them |
| Supabase Auth: sign-ups ON, Confirm email OFF | ⚠️ | Dashboard setting; verify |
| Supabase Auth: minimum password length 10 | ⚠️ | Dashboard setting (the app enforces 10 itself, Supabase endpoints do not unless set) |
| Supabase Auth: site URL and redirect URLs match the production URL (and any local URL you use) | ⚠️ | Dashboard setting; verify |
| Backups and restore drill | ⚠️ | See [backup-and-recovery.md](backup-and-recovery.md); plan retention to be checked in the dashboard |
