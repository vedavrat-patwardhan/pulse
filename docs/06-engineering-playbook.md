# 06 — Engineering Playbook (rules for every implementer)

Read `AGENTS.md` (Next.js 16 has breaking changes; the docs are in `node_modules/next/dist/docs/`) and the relevant docs in this folder before coding.

## Stack facts
- Next 16.4 App Router under `src/app`, React 19, Cache Components ON. Reading `searchParams`, `params`, `cookies()` or uncached data must happen inside a `<Suspense>` boundary, or the dev server warns ("instant-shell-url-data"). The pattern is in `src/app/(auth)/login/page.tsx`.
- Middleware is `src/proxy.ts`.
- Prisma 7.10.1: `prisma.config.ts` (loads `.env.local`), client generated at `src/generated/prisma` (import from `@/generated/prisma/client`, check the existing code for the exact path), db client in `src/lib/db.ts`. Run the CLI as `./node_modules/.bin/prisma` (`pnpm exec prisma` trips pnpm's build-script check).
- TS `strict: true`. `noUncheckedIndexedAccess` is off, but guard indexed access in our own code anyway.
- UI: Hairline UI components live in `src/components/*.tsx` (installed with `pnpm dlx shadcn@latest add @hairline/<name> --yes`). PULSE compositions live in `src/components/pulse/`. Icons are in `src/components/icons/`. Use theme classes only (`bg-background bg-card text-foreground text-muted-foreground border-border bg-primary text-primary-foreground text-success text-warning text-destructive`, `font-display` for big numerals, `tabular-nums`). Light theme only. No hard-coded hex colours in our code.
- Auth: `requireUser()` from `@/lib/auth` returns `{ id, email }`. Build a context with `{ userId, tz }` (tz from `UserSettings.timezone`). `src/lib/context.ts` has the type; add a `getCtx()` helper there if it's missing.

## Architecture rules
- Module layout: `src/modules/<domain>/{domain,application,infrastructure}/` plus `schemas.ts` (zod) and `index.ts` (public API).
- **domain/**: pure TS, no Prisma/React/Next imports. All business rules live here, with unit tests in `tests/unit/<domain>/*.test.ts`.
- **application/**: use cases `fn(ctx, input)`. Validate input with zod. Use `db.$transaction` for multi-row writes. Write `AuditLog` (via `writeAudit`) for edits to past data, deletions and target changes. Bump `version`, and check `baseVersion` → `ConflictError`. This is the ONLY place mutations happen.
- **infrastructure/**: Prisma repositories. EVERY query filters by `userId`. Soft-deleted rows (`deletedAt`) are excluded by default.
- Server actions live next to routes (`actions.ts`, `"use server"`). They call `requireUser()`, build ctx, call a use case, `revalidatePath`, and return `{ ok: true, data } | { ok: false, error }`. Never trust client-sent userId.
- IDs for client-creatable rows: `uuidv7()` from the `uuidv7` package.
- Time: use `src/lib/time.ts` helpers only. Local schedule = `(localDate "YYYY-MM-DD", minute)`. Instants = `Date` (timestamptz). `localDate` is a Prisma `@db.Date`, so convert with a single helper (UTC-midnight Date ↔ "YYYY-MM-DD") and never via `toISOString()` of a local instant.
- Units are stored canonically (kg, cm, ml, g, kcal, m, sec), with the entered unit stored alongside where relevant.
- Missing data is `null`, never `0`.
- No fake data in production code paths. No non-functional buttons: anything not implemented yet is simply absent.
- Health copy: no diagnoses, no guarantees, and suggest a professional when the rules say so.

## Database migrations (IMPORTANT)
1. Edit `prisma/schema.prisma`.
2. Generate SQL by diffing the **previous committed schema** against the new one (not the live DB: `--from-config-datasource` fails with P4002 because of the `user_profile_id_auth_users_fkey` cross-schema FK to `auth.users`). Write the old schema to a temp file first:
   ```bash
   mkdir -p prisma/migrations/<YYYYMMDDHHMMSS>_<name>
   git show HEAD:prisma/schema.prisma > <scratchpad>/old.prisma
   PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1 ./node_modules/.bin/prisma migrate diff \
     --from-schema <scratchpad>/old.prisma --to-schema prisma/schema.prisma --script \
     --output prisma/migrations/<YYYYMMDDHHMMSS>_<name>/migration.sql
   ```
   (If earlier schema changes are uncommitted, use the schema as of the last applied migration instead of `HEAD`.)
3. **Inspect the SQL.** Delete any statement that drops or alters objects Prisma doesn't model: the `user_profile_id_auth_users_fkey` FK, CHECK constraints, RLS policies, `ENABLE ROW LEVEL SECURITY`. The file must contain only plain SQL (no box-drawing characters or notices).
4. Append to the same file: CHECK constraints for the new tables, `ALTER TABLE … ENABLE ROW LEVEL SECURITY`, and owner policies (copy the pattern in `prisma/migrations/20261130130100_security/migration.sql`). App-provided reference rows with `user_id IS NULL` get an extra `FOR SELECT TO authenticated USING (user_id IS NULL OR user_id = (select auth.uid()))` policy.
5. **Do NOT apply it** (`migrate deploy`/`dev`/`db push` are forbidden for implementers). The lead reviews and applies it. Run `./node_modules/.bin/prisma validate` and `pnpm db:generate`.

## Verification (what "done" means)
- `pnpm exec eslint <changed files>` is clean.
- File-scoped typecheck: a temp tsconfig in your scratchpad that `extends` the project tsconfig, with `files` = your changed files + `next-env.d.ts` + `src/types/**/*.d.ts` if any. Never run a whole-project `tsc`.
- Unit tests for every domain rule (`pnpm test`). Integration tests (`tests/integration`, real DB, `describe.skipIf(!process.env.DATABASE_URL)`) only after the lead has applied the migration. Write them; the lead runs them.
- Do NOT run `pnpm build` / `pnpm dev` / Playwright when another implementer may be running in parallel. The lead runs them.
- Do NOT commit. The lead reviews, builds, commits and pushes.
- Report: files changed, public API (signatures), migration path, check results, and anything deferred or uncertain.

## Lessons learned (keep adding)
- **Pages inside `(app)` must call `getAppCtx()`** (from `@/lib/get-ctx`), not `getCtx()`. A layout's redirect does NOT stop the page from rendering in parallel. Without this, a page can run use cases (for example, creating a daily plan) for a user who hasn't onboarded yet.
- `createSupabaseServerClient()` awaits `connection()` first, because supabase-js reads `Date.now()` during init, which Cache Components flags.
- Use `$executeRaw` (not `$queryRaw`) for statements that return `void` (for example, `pg_advisory_xact_lock`).
- Remote DB (Singapore): batch reads/writes in a use case, and give interactive transactions `{ timeout: 20000, maxWait: 10000 }` when they touch many rows.
- After deleting routes, `rm -rf .next` before building (stale generated route types).
- E2E test account: `E2E_EMAIL` / `E2E_PASSWORD` live in `.env.local` (git-ignored). Use them in Playwright via `process.env`, and never print them.
- **Any use case that stamps a time must accept an optional client `at` (bounded) so offline replays keep the real time.** Use `atSchema` / `resolveAt(at)` from `@/lib/at` (max 2 min in the future, 48 h in the past, else `InvalidInputError`; default now), pass the result as the domain's `now`, and have the client send `at: new Date().toISOString()` captured at tap time (in the queued payload too).
- `next/dynamic` options must be an inline object literal at each call site (not a shared const); Turbopack fails the build otherwise. File-scoped `tsc` and eslint don't catch this — only `pnpm build` does, so the lead runs a full build before every push.
- Route handlers whose response depends on the caller must `await connection()` before any try/catch (otherwise Next's prerender bail-out gets swallowed at build time). Tests that call such handlers directly mock `connection` from `next/server`.
- Never chain `commit && push` after a test command piped to `grep`: the pipe's exit status hides failures. Run tests, check, then commit.
- **The Supabase Data API is revoked** (anon/authenticated have no privileges on public tables). Never add client-side `supabase-js` data access; every read/write goes through server actions, route handlers and Prisma.
- **Stamp offline ops with the server session user.** The `(app)` layout passes the verified `user.id` to `AppShell` → `SessionUserProvider` → `engine.setSessionUser`; never stamp from the IndexedDB `userId` meta. On mismatch the meta resets and the old account's ops are quarantined (shown as "from another account", never sent). Sign-out clears Dexie and `pulse-*` caches client-side and sends `Clear-Site-Data`.
- **Security headers live in `next.config.ts` (`headers()`)**: frame-ancestors/base-uri/form-action/object-src CSP (no `script-src`, Next inline scripts), X-Frame-Options, Referrer-Policy, nosniff, Permissions-Policy, HSTS. `/sw.js` keeps `Cache-Control: no-cache` + `Service-Worker-Allowed: /`.
- Route handlers may only export HTTP methods and Next config names; keep helpers non-exported (a stray export fails the build's route type check, not file-scoped tsc).
- Client-supplied ids can collide with another user's rows: map Prisma `P2002` through `mapDbError` (`src/lib/errors.ts`), already wired into `toActionResult` and the sync apply path.
- **Popovers inside a modal `<dialog>` must portal into that dialog**, not `document.body`: `showModal()` puts the dialog in the top layer and makes the rest of the page inert, so a Select/TimePicker/DatePicker/Combobox/DropdownMenu/Tooltip portalled to `body` opens invisibly behind the sheet. The floating components use `usePortalHost(anchorRef)` from `@/components/floating`; any new floating surface must too.
- **A server component can't read non-component exports of a `"use client"` module** (they arrive as opaque client references, so `DETAIL_RANGES.some` throws at render). Put shared constants and types in a plain module (for example `detail-ranges.ts`) and import it from both sides.
- `useSyncExternalStore` server snapshots (`getServerSnapshot`) must return a referentially stable value (a module constant), never a fresh `[]`; React logs "getServerSnapshot should be cached" on every page otherwise.
- E2E (Playwright) gotchas: the sync pill's visible text morphs between labels (it can contain both the old and new text), so assert its `aria-label` (`/^Synced/`, `/^Offline · 1 pending/`). Swipe-row actions (Delete) only become clickable on hover/focus: focus the row's first button first. Click only after React has hydrated the control (`waitHydrated` in `tests/e2e/helpers.ts`), and after a mutation wait for `networkidle` before navigating, or the in-flight server action is aborted.
