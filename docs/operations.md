# Operations

## Day-to-day

- **Adding family or friends:** send them the URL (https://pulse-vp.netlify.app). They sign up themselves at `/login` with email + password and go through onboarding. Nothing for you to do, provided sign-ups are ON (see below).
- **Creating an account for someone, or resetting a password:** use the admin scripts (`pnpm user:create`, `pnpm user:password`, `pnpm user:list`), described next. There is no email-based reset.
- **Checking who has an account:** `pnpm user:list` (email, created, last sign-in, onboarded; no secrets).
- **Removing a user:** the user can delete their own account in Me > Danger zone, which removes their photos, auth user and all rows.

## User accounts

PULSE has open self sign-up with email + password and no email verification (no magic links). In the Supabase dashboard, Authentication > Sign In / Providers, "Allow new users to sign up" must be ON and "Confirm email" OFF, so sign-up returns a session immediately. Trade-off: anyone with the URL can register; data isolation keeps accounts separate, and an optional invite code is a possible later addition. There is no email-based password reset, so the owner creates accounts or resets passwords with these commands (they need `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `DATABASE_URL` in `.env.local`):

```bash
pnpm user:create <email> [displayName]   # create a user (email pre-confirmed) + profile and settings
pnpm user:password <email>               # set a new password for an existing user
pnpm user:list                           # email, created, last sign-in, onboarded (no secrets)
```

`user:create` and `user:password` read the password from a hidden interactive prompt (typed twice, minimum 10 characters). It is never taken from arguments or environment variables, and the commands refuse to run without a TTY.

## Supabase Auth settings (owner, dashboard)
- Set Authentication > Sign In / Providers > Email > **Minimum password length = 10**. The app enforces 10 characters server-side, but Supabase accepts shorter passwords on its own endpoints unless this is set.
- Authentication > URL Configuration: set the Site URL to https://pulse-vp.netlify.app and add any other origin you use (for example `http://localhost:3000`) to the redirect URLs.
- Account deletion (Me > Danger zone) removes the user's Storage photos, then the auth user; rows cascade from `user_profile`. It needs `SUPABASE_SECRET_KEY` on the server.

## Notifications and reminders

Reminders are optional: the whole app works with no push and no cron. Two delivery paths exist.

- **Web Push (closed app).** A scheduled Netlify function (`netlify/functions/send-reminders.mts`, every 5 minutes) POSTs to `/api/internal/reminders` with the `x-cron-secret` header. The route compares it to `CRON_SECRET` in constant time (401 otherwise), runs `runReminderTick`, and returns counts only (no personal data). A tick is idempotent per 5-minute window because each rule records `lastSentAt`.
- **In-app fallback (open app).** `ReminderTicker` asks the server once a minute what is due and shows a toast. It stays quiet on devices where push is on. This is the only path on iPhone/iPad until PULSE is added to the Home Screen.

Environment variables (Netlify site settings and `.env.local`; never commit or log values): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` or `https:` URL), `CRON_SECRET` (16+ characters). `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is inlined at build time, so set it before the build. Netlify provides `URL` itself; scheduled functions only run on published deploys. Generate a key pair once with `pnpm exec web-push generate-vapid-keys`; changing it invalidates every existing subscription (users turn notifications on again).

Behaviour: reminders are computed in each user's timezone; quiet hours may cross midnight; at most one interval-type notification (water, movement, eye rest) per user per 45 minutes, and everything due in the same window is merged into one notification. Push messages use TTL 15 minutes. A 404/410 from the push service deletes that subscription and writes an `AuditLog` row; other failures increment `failedCount`. Default rules are created on a user's first visit to `/me/notifications` (and right after onboarding) for any kind they have no rule for; rules the user deleted are not re-created.

iOS: web push works only for PULSE installed to the Home Screen (iOS 16.4+), and permission is requested only when the user taps "Turn on notifications".

Manual tick (for debugging; prints counts only): `curl -s -X POST -H "x-cron-secret: $CRON_SECRET" "$SITE_URL/api/internal/reminders"`.

## Deploys and rollbacks

Netlify builds and deploys every push to `main` (`pnpm build`, Node 22). The build does not touch the database.

- **Roll back the app:** Netlify > Deploys, open a previous good build, then "Publish deploy". This takes effect immediately and does not revert the database. Publishing an older deploy locks auto-publishing until you unlock it ("Start auto publishing"), so unlock it once the fix is on `main`.
- **Roll back the database:** migrations are forward-only. To undo a schema change, write a new migration that reverses it (see the recipe in [06 — Engineering playbook](06-engineering-playbook.md)), commit it, and apply it. Restoring a backup is a last resort ([backup-and-recovery.md](backup-and-recovery.md)).
- **Order matters:** apply an additive migration first, then deploy code that uses it. For a removal, deploy code that no longer uses the column first, then migrate.
- Environment variable changes need a new deploy to take effect, and `NEXT_PUBLIC_*` values are inlined at build time.

## Applying migrations

```bash
./node_modules/.bin/prisma migrate deploy      # or: pnpm db:deploy
```

- It reads `DIRECT_URL` (falls back to `DATABASE_URL`) from `.env.local` through `prisma.config.ts`. Check that the file points at the database you intend before running it.
- **Never** run `prisma migrate dev` or `prisma db push` against production. `migrate dev` can reset data and `db push` bypasses migration history and the hand-written RLS, constraint and storage SQL.
- Authoring a migration (diff against the previous committed schema, strip statements Prisma should not manage, append CHECK/RLS/policies) is described in [06 — Engineering playbook](06-engineering-playbook.md), "Database migrations".
- Take a backup before a migration that drops or rewrites data ([backup-and-recovery.md](backup-and-recovery.md)).
- After applying, run `./node_modules/.bin/prisma migrate status` to confirm nothing is pending.

## Monitoring

PULSE has no paid monitoring stack; check these places.

| What | Where | Look for |
|---|---|---|
| Reminders | Netlify > Functions > `send-reminders` logs | A line `send-reminders: 200` every 5 minutes. `401` means `CRON_SECRET` differs between the function and the app; a "URL or CRON_SECRET is not set" error means a missing variable |
| App errors | Netlify > Logs (function logs for the server) | Lines tagged `[action]`, `[api]`, `[sync]`, `[export]`, `[reminders]` |
| Database | Supabase > Logs (Postgres, API, Auth) and Reports | Connection spikes, slow queries, auth failures |
| Storage | Supabase > Storage | Bucket `progress-photos` exists and is private |
| Client sync queues | Me > Sync (`/me/sync`) in each user's app | Pending count that does not drain, failed operations, conflicts to review |
| Backups | Supabase > Database > Backups | Latest backup date; see [backup-and-recovery.md](backup-and-recovery.md) |

Logs should not contain health data or secrets. If you ever see either in a log, treat it as an incident and fix the log line.

## Incident checklist

**Suspected data leak** (a user sees another user's data, a token or key is exposed):
1. Contain: rotate the exposed secret first (see Secret rotation). If a bug shows other users' data, publish the last good deploy right away.
2. Confirm scope: Supabase logs, `ApiAccessLog` for token use, `AuditLog` for exports and token events.
3. Revoke API tokens for affected users (Me > API access), and reset passwords if credentials may be exposed.
4. Fix, add a regression test (see `tests/integration/isolation.test.ts`), deploy, and tell affected users.

**Lost or corrupted data:**
1. Stop further damage (publish a previous deploy if a release caused it).
2. Check whether it is a sync problem first: Me > Sync for queued or conflicted operations, and the soft-deleted rows (`deletedAt`) that can be restored.
3. Restore from Supabase backup or your last dump into a scratch project, copy back the missing rows ([backup-and-recovery.md](backup-and-recovery.md)).

**Broken deploy:**
1. Netlify > Deploys: read the build log. If production is broken, publish the last good deploy.
2. If the cause is a migration, do not roll the code back past it blindly; write a corrective forward migration.
3. Reproduce locally, fix, and push to `main`.

## Secret rotation

Rotate on suspicion of exposure, when someone with access leaves, and at least yearly. Set new values in Netlify, redeploy, and update `.env.local`.

| Secret | Impact and steps |
|---|---|
| VAPID keys (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) | Generate a new pair with `pnpm exec web-push generate-vapid-keys`, set both in Netlify, redeploy (the public key is inlined at build time). **Every existing push subscription stops working and users must turn notifications on again** (Me > Notifications). `VAPID_SUBJECT` can change without this effect |
| `CRON_SECRET` | Change it in Netlify and redeploy. The app and the scheduled function read the same variable, so reminders resume after the deploy |
| `SUPABASE_SECRET_KEY` | Create a new secret key in Supabase (Project Settings > API Keys), update Netlify and `.env.local`, redeploy, then delete the old key. Photos and account deletion need it |
| Database password | Reset it in Supabase (Database settings), then update `DATABASE_URL` and `DIRECT_URL` (Netlify and `.env.local`) and redeploy. Expect brief errors until the deploy is live |
| User API tokens | Users rotate or revoke them in Me > API access |
| E2E test account password | Change it with `pnpm user:password` and update `.env.local` |

Never paste secret values into chats, issues or commits.

## Tempo (in-app assistant)

- **Env var:** `ANTHROPIC_API_KEY` (server only, set in Netlify and `.env.local`; never `NEXT_PUBLIC_`). Without it Tempo shows "Tempo isn't set up yet" and everything else works. Rotate it in the Anthropic console, update Netlify, redeploy.
- **Model and request:** Routed per turn (see Tempo model routing; Opus 5.5 is the advisor), streaming through the beta messages endpoint, `output_config.effort: "low"`, adaptive thinking (always on for this model; `thinking` is not sent), `tool_choice: auto`, `max_tokens: 4096`, at most 8 tool rounds per message, refusal fallbacks on (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). Constants live in `src/modules/assistant/domain/constants.ts`.
- **Caching and history:** the system prompt and tool list are the cached prefix (breakpoint on `system`, plus automatic caching of the conversation). Today's date, local time, timezone and plan snapshot ride in the latest user turn. History is append-only: each API message's content (thinking blocks included) is stored verbatim in `AssistantMessage.content` and replayed unchanged. Do not edit the system prompt or tool schemas casually: it invalidates caches and stored thinking blocks.
- **Netlify limits:** the chat route streams from a serverless function with an execution time limit (`maxDuration = 60`). Turns are kept short; a client disconnect aborts the model call and anything already saved stays valid. If turns time out in production, lower `MAX_TOOL_ITERATIONS` or the effort.
- **Tempo model routing:** `domain/model-router.ts` picks the model per turn. A short (160 characters or less), photo-free message with exactly one plain logging intent (water or a meal) and no planning, change, question or summary words goes to `claude-haiku-5-5` (effort low, no `fallbacks`: Haiku 5.5 has no server-side fallback, no advisor). Everything else, and any follow-up to a routine change, goes to `claude-sonnet-5-5` (effort low, `fallbacks: "default"`) with the advisor tool (`advisor_20260301`, Opus 5.5 as advisor, at most 2 consultations per call) which the system prompt limits to multi-step planning or ambiguous requests. Both betas (`server-side-fallback-2026-07-01`, `advisor-tool-2026-03-01`) are always sent so mixed histories stay valid. A conversation may alternate models; stored blocks (thinking, advisor results) are replayed unchanged and the API drops what a model cannot read. Prompt caching is per model, so a switch costs one cache write. Each call stores its served model and token breakdown (and advisor tokens in `advisor_usage`, billed at Opus rates); prices live in `domain/pricing.ts` and the estimate is shown at Me > Tempo usage. No new model call starts after 14 s and a running one is aborted at 22 s; the turn then ends with a reply built from the tool summaries.
- **Cost controls:** per user per local day, 60 messages and 20 photos (`RateLimitWindow`, keys `tempo:messages:<user>` / `tempo:images:<user>`), 3 photos and 4000 characters per message, request body at most 12 MB, photos resized to 1568 px on the device, conversations roll over after 40 messages or 12 hours idle.
- **Data retention:** conversations, messages and actions are deleted 30 days after the last message (`expiresAt`). Meal photos are uploaded to the Anthropic Files API (only the file id is stored; the pixels never enter history) and deleted with the conversation; they also expire on their own after 8 days. `purgeExpiredConversations()` runs on about 1% of chat requests; it can also be called from the reminders cron (`src/app/api/internal/reminders/route.ts`) to purge on a schedule. A conversation whose files could not be deleted is kept and retried.
- **Privacy:** tools only see the signed-in user's rows (the verified context, never a user id from the model). Tempo sends chat content, photos, relevant app context and tool results to Anthropic. Drafting in the trainer sends the entered training profile, selected start date and recent workout, assessment and pain summaries. Custom workout drafts send the entered description. The trainer uses the existing API key and message quota. Users can export their Tempo chats (text and times) from Me > Export; undo payloads, raw content blocks and file ids are not exported.
- **Undo:** every change Tempo makes records an `AssistantAction` with its inverse; `POST /api/assistant/actions/<id>/undo` applies it within 1 hour, only if the affected rows haven't changed since (version checks), otherwise 409.
