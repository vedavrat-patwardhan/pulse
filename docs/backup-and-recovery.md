# Backup and recovery

PULSE is a personal app. The goal is: never lose the data, and be able to bring the app back on a fresh Supabase project in an afternoon. No backup tooling is built into the app; this is a manual runbook.

Never paste connection strings, keys or passwords into tickets, chat or commits. Commands below read them from environment variables (`DIRECT_URL`, etc.) loaded from `.env.local`.

## What holds data

| Data | Where | Backed up by |
|---|---|---|
| All app rows (`public` schema: profile, plans, logs, training, nutrition, audit, tokens, push subscriptions...) | Supabase Postgres | Supabase backups; your own `pg_dump` |
| Accounts (email, password hash) | Supabase Auth (`auth.users`, `auth.identities`) | Supabase backups; a careful separate dump |
| Progress photos (`photos/{userId}/{photoId}.jpg`) | Storage bucket `progress-photos` (private) | Not in database backups; download separately |
| Code, migrations, seed data | Git repository | Git remote |
| Configuration and secrets | Vercel and reminder deployment environment variables, Supabase dashboard settings | Your password manager (not this repo) |
| Unsynced offline entries | Each user's device (IndexedDB) | Nothing; they sync when the device is online |

Important: database backups and `pg_dump` contain the **rows** that point to photos, but not the photo **files**. The Storage objects must be copied on their own.

## 1. Supabase built-in backups

Check what your plan gives you in the Supabase dashboard (Database > Backups). Do not assume:

- Paid plans typically include daily backups with a limited retention window. Free plans may not include downloadable backups.
- Point-in-time recovery (PITR) is a separate add-on. If it is enabled, the Backups page shows it.
- Dashboard backups cover the database. They do not include Storage objects.

Write down the plan, retention and whether PITR is on, in your own notes. If there is no usable built-in backup, the self-managed backup below is your only safety net, so run it on a schedule.

## 2. Self-managed logical backup (`pg_dump`)

Prerequisites: `pg_dump` and `psql` at a major version at least as new as the Supabase Postgres server (`SHOW server_version;`).

Use `DIRECT_URL` (direct or session-pooler, port 5432). Do not use the transaction-pooler `DATABASE_URL` for dumps. If `DIRECT_URL` carries Prisma-only query parameters (for example `pgbouncer=true`, `schema=`), remove them before passing it to `pg_dump`.

```bash
set -a; source .env.local; set +a
STAMP=$(date +%Y%m%d)

# Custom format: compressed, restorable selectively with pg_restore.
pg_dump "$DIRECT_URL" --schema=public --no-owner --no-privileges \
  --format=custom --file="pulse-public-$STAMP.dump"
```

This includes the `_prisma_migrations` table, the app-default reference rows (exercises, foods) and every user's data. Treat the file as sensitive health data: store it encrypted (for example on an encrypted disk or in an encrypted archive), never in the repository, and delete old copies.

### Auth users

`--schema=public` does not include accounts. `public.user_profile.id` has a foreign key to `auth.users`, so after a restore into a new project the same user ids must exist in `auth.users` or the rows cannot be loaded. Options:

1. Rely on the Supabase dashboard backup for the `auth` schema (restores users with their original ids).
2. Dump the two tables yourself, with care. The output contains password hashes, so protect it like a credential:

```bash
pg_dump "$DIRECT_URL" --data-only --no-owner --no-privileges \
  --table=auth.users --table=auth.identities \
  --file="pulse-auth-$STAMP.sql"
```

Verify the dump loads into a scratch project before relying on it (the Supabase-managed `auth` schema changes between versions, so a dump from an older project may need adjustment). If users cannot be restored with their ids, the fallback is to create new accounts and import each person's own export (see "Per-user export" below). That loses nothing the export covers but changes ids.

## 3. Storage objects (progress photos)

No script is needed. Either:

- **Dashboard:** Storage > `progress-photos` > open `photos/` > select folders/files > Download. Practical for a small number of photos.
- **Supabase CLI** (logged in and linked to the project; run `supabase storage cp --help` to confirm flags for your CLI version, the command is currently marked experimental):

```bash
supabase link --project-ref <project-ref>
supabase storage cp -r ss:///progress-photos/photos ./photos-backup --experimental
```

Keep the folder structure `photos/{userId}/{photoId}.jpg`. Object paths are stored in `progress_photo.storage_path`, so the paths must be identical on restore.

## 4. Per-user export (third copy)

Each user can download their own data from **Me > Data export** (`/me/export`, backed by `GET /api/export`): JSON for everything, CSV per table. See [api.md](api.md). Ask each person to do this occasionally. Limits: it is per user, soft-deleted rows and photo image files are not included (photo details are), and importing it back is manual. It is a safety copy and a way to move one person, not a replacement for database backups.

## Recommended routine

| Frequency | Action |
|---|---|
| Daily | Supabase built-in backup, if your plan has it |
| Weekly or after big changes | `pg_dump` of `public` (and `auth` tables if you are not relying on dashboard backups) |
| Monthly | Download new photos from Storage; run the restore drill below |
| Occasionally | Users export their own data |

## Restore into a fresh project

Use this for a lost or corrupted project, or for the drill. Do the steps in order.

1. **Create a new Supabase project** (same region if possible). Note the API URL, publishable key, secret key, and the pooled and direct connection strings. Re-apply Auth settings: sign-ups ON, Confirm email OFF, minimum password length 10, site URL and redirect URLs (see [operations.md](operations.md)).
2. **Point your shell at the new project.** Put the new `DATABASE_URL` and `DIRECT_URL` in a scratch env file (not the production `.env.local` until you are ready to switch).
3. **Create the schema:** `./node_modules/.bin/prisma migrate deploy`. This creates the tables, constraints, RLS policies, Data API revoke, and the private `progress-photos` bucket with its storage policies (the bucket is created by a migration; you do not create it by hand).
4. **Restore accounts first** (`auth.users`, `auth.identities`) from the dashboard backup or your `pulse-auth-*.sql` dump, so the `user_profile` foreign key is satisfied.
5. **Restore app data** into the migrated schema. Because the schema already exists, load data only:

```bash
pg_restore --data-only --disable-triggers --no-owner --no-privileges \
  -d "$DIRECT_URL" pulse-public-YYYYMMDD.dump
```

   `--disable-triggers` needs a superuser-capable role; if it is refused, restore in a scratch database first or load table by table in foreign-key order. Skip `_prisma_migrations` if it conflicts (migrate deploy already recorded the migrations).
6. **If you restored without app-default rows**, run `pnpm db:seed` (idempotent upserts by slug).
7. **Re-upload photos:** `supabase storage cp -r ./photos-backup ss:///progress-photos/photos --experimental` (or upload through the dashboard), keeping paths identical.
8. **Deploy against the restored project.** Update `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` and `DIRECT_URL` in Vercel and the reminder deployment, then redeploy both. Existing sessions will need a fresh sign-in. During a planned move, verify the restored project before changing production and take a final copy during a brief write pause to pick up anything written since the first backup.
9. **Push notifications:** push subscriptions are in the database and still work if the VAPID keys are unchanged. Otherwise users must turn notifications on again.
10. **Verify:** sign in, check Today, a past day's logs, a progress photo, Me > Sync (no stuck queue), and `pnpm user:list` against the new project.
11. **Tell users** that anything logged offline but not synced before the incident will sync from their device once they open the app (the server ignores duplicates by operation id).

## Expectations (personal app)

| | Target | Reality |
|---|---|---|
| RPO (data you can lose) | Up to 1 day | Equals the age of your newest backup. With daily Supabase backups, up to about a day; with only weekly `pg_dump`, up to a week; with PITR, minutes. Photos: since your last download. |
| RTO (time to be back) | Same day | Create project, migrate, restore, re-upload photos, update env, redeploy: roughly 1 to 3 hours if the backups are at hand and the drill has been practised. |

## Monthly restore drill

A backup you have not restored is a guess. Use a throwaway Supabase project, never production.

- [ ] Take (or pick) the newest `pg_dump` and auth dump; note their dates.
- [ ] Create a scratch project; run `prisma migrate deploy` against it; confirm the `progress-photos` bucket exists.
- [ ] Restore `auth` then `public` data; no errors, or errors understood and noted.
- [ ] Row counts match production for a few key tables (`user_profile`, `daily_plan`, `water_log`, `meal_entry`, `training_session`, `progress_photo`).
- [ ] Re-upload a sample of photos; open one via the app against the scratch project.
- [ ] Run the app locally against the scratch project, sign in as a test user and open Today and Insights.
- [ ] Record the date, how long it took, and anything to fix in this document.
- [ ] Delete the scratch project and any local dump copies you no longer need.
