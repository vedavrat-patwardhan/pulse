# PULSE

*Your health. Your rhythm.*

PULSE is a personal health and performance app (installable PWA) for planning the day and recording training, nutrition, water, sleep, recovery, body metrics and progress photos, then analysing trends over time. It works offline (logging is queued and synced when you are back online), sends optional reminders, and keeps every account's data separate. It is built for one owner and a small circle of family and friends.

Live: https://pulse-vp.netlify.app

## Stack

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript strict |
| UI | Tailwind CSS v4, shadcn/ui theme variables, Hairline UI components, Recharts |
| Data | Supabase Postgres, Prisma 7 (Prisma Migrate is the only migration system) |
| Auth / files | Supabase Auth (email + password, cookie sessions), Supabase Storage (private bucket `progress-photos`) |
| Offline | Hand-written service worker (`public/sw.js`), Dexie (IndexedDB) operation queue, `/api/sync` |
| Reminders | Web Push (`web-push`) driven by a Netlify scheduled function |
| Hosting | Netlify |
| Tests | Vitest (unit and integration), Playwright (E2E) |

## Local setup

Requirements: Node 22, pnpm 12 (`packageManager` is pinned in `package.json`), and a Supabase project (hosted, or local via `supabase start`).

```bash
pnpm install
cp .env.example .env.local        # then fill in the values (see the comments in the file)
pnpm db:generate                  # generate the Prisma client into src/generated/prisma
./node_modules/.bin/prisma migrate deploy   # apply migrations
pnpm db:seed                      # app-default reference data (exercise library, food database)
pnpm dev                          # http://localhost:3000
```

Use `./node_modules/.bin/prisma` rather than `pnpm exec prisma` (pnpm's build-script check trips on it). Only ever use `migrate deploy` against a database you care about; see [docs/operations.md](docs/operations.md).

`.env.local` is git-ignored. Never commit real values.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | Start the Next.js dev server |
| `pnpm build` | `prisma generate` then `next build` (what Netlify runs) |
| `pnpm start` | Serve the production build |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (Vitest, `unit` project) |
| `pnpm test:integration` | Integration tests against a real database (needs `DATABASE_URL`) |
| `pnpm test:e2e` | Playwright E2E tests (starts `pnpm dev` if nothing is on port 3000) |
| `pnpm db:generate` | Generate the Prisma client |
| `pnpm db:migrate` | `prisma migrate dev` (local development databases only) |
| `pnpm db:deploy` | `prisma migrate deploy` (apply committed migrations) |
| `pnpm db:seed` | Seed app-default exercises and foods (idempotent) |
| `pnpm db:seed:personal` | Optional: pre-fill from a git-ignored local fixture (see `prisma/seed/personal.example.json`) |
| `pnpm user:create <email> [name]` | Create a user (admin script, prompts for a password) |
| `pnpm user:password <email>` | Set a new password for a user (admin script) |
| `pnpm user:list` | List users: email, created, last sign-in, onboarded |

## Project structure

PULSE is a modular monolith. Routes call use cases; use cases are the only place data is mutated.

```
src/
  app/           routes, layouts, server actions, route handlers (/api/sync, /api/export, /api/v1, /api/internal)
  modules/<domain>/{domain,application,infrastructure}/  business rules, use cases, Prisma repositories
  components/    Hairline UI sources and PULSE compositions (components/pulse)
  lib/           auth, db, env validation, time, errors, audit
  offline/       Dexie store, operation queue, sync engine
  proxy.ts       session middleware
prisma/          schema.prisma, migrations/ (includes RLS, bucket and Data API revoke SQL), seed/
netlify/functions/send-reminders.mts   scheduled function (every 5 minutes)
public/sw.js     service worker
scripts/users/   admin user scripts
tests/           unit/, integration/, e2e/
docs/            documentation (index in docs/README.md)
```

## Testing

- **Unit** (`pnpm test`): domain rules, schemas, offline queue and sync engine. No database or network needed.
- **Integration** (`pnpm test:integration`): use cases against a real Postgres. Requires `DATABASE_URL`; the suites skip themselves without it. Run them only against a database whose migrations are applied, and preferably not production.
- **E2E** (`pnpm test:e2e`): Playwright on mobile (Pixel 7) and desktop Chrome. Authenticated specs use a dedicated test account from `.env.local` (`E2E_EMAIL`, `E2E_PASSWORD`) and skip themselves when those are not set.

## Deploy

Netlify builds and deploys every push to `main` (`netlify.toml`: `pnpm build`, Node 22, functions in `netlify/functions`). Database migrations are not run by the build; apply them yourself before or with a release that needs them (see [docs/operations.md](docs/operations.md)).

Environment variables (set in Netlify site settings; names only):

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Public site URL |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase API URL and publishable key |
| `SUPABASE_SECRET_KEY` | Server-only admin key (photos, account deletion) |
| `DATABASE_URL` | Pooled connection used at runtime |
| `DIRECT_URL` | Direct or session-pooler connection used by Prisma Migrate |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push (public key is inlined at build time) |
| `CRON_SECRET` | Shared secret (16+ characters) for the reminder tick |

## Documentation

See [docs/README.md](docs/README.md). Highlights: [operations](docs/operations.md), [backup and recovery](docs/backup-and-recovery.md), [production readiness](docs/production-readiness.md), [API and export](docs/api.md), [engineering playbook](docs/06-engineering-playbook.md).
