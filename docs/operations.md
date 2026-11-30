# Operations

## User accounts

PULSE has open self sign-up with email + password and no email verification (no magic links). In the Supabase dashboard, Authentication > Sign In / Providers, "Allow new users to sign up" must be ON and "Confirm email" OFF, so sign-up returns a session immediately. Trade-off: anyone with the URL can register; data isolation keeps accounts separate, and an optional invite code is a possible later addition. There is no email-based password reset, so the owner creates accounts or resets passwords with these commands (they need `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `DATABASE_URL` in `.env.local`):

```bash
pnpm user:create <email> [displayName]   # create a user (email pre-confirmed) + profile and settings
pnpm user:password <email>               # set a new password for an existing user
pnpm user:list                           # email, created, last sign-in, onboarded (no secrets)
```

`user:create` and `user:password` read the password from a hidden interactive prompt (typed twice, minimum 10 characters). It is never taken from arguments or environment variables, and the commands refuse to run without a TTY.

## Notifications and reminders

Reminders are optional: the whole app works with no push and no cron. Two delivery paths exist.

- **Web Push (closed app).** A scheduled Netlify function (`netlify/functions/send-reminders.mts`, every 5 minutes) POSTs to `/api/internal/reminders` with the `x-cron-secret` header. The route compares it to `CRON_SECRET` in constant time (401 otherwise), runs `runReminderTick`, and returns counts only (no personal data). A tick is idempotent per 5-minute window because each rule records `lastSentAt`.
- **In-app fallback (open app).** `ReminderTicker` asks the server once a minute what is due and shows a toast. It stays quiet on devices where push is on. This is the only path on iPhone/iPad until PULSE is added to the Home Screen.

Environment variables (Netlify site settings and `.env.local`; never commit or log values): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` or `https:` URL), `CRON_SECRET` (16+ characters). `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is inlined at build time, so set it before the build. Netlify provides `URL` itself; scheduled functions only run on published deploys. Generate a key pair once with `pnpm exec web-push generate-vapid-keys`; changing it invalidates every existing subscription (users turn notifications on again).

Behaviour: reminders are computed in each user's timezone; quiet hours may cross midnight; at most one interval-type notification (water, movement, eye rest) per user per 45 minutes, and everything due in the same window is merged into one notification. Push messages use TTL 15 minutes. A 404/410 from the push service deletes that subscription and writes an `AuditLog` row; other failures increment `failedCount`. Default rules are created on a user's first visit to `/me/notifications` (and right after onboarding) for any kind they have no rule for; rules the user deleted are not re-created.

iOS: web push works only for PULSE installed to the Home Screen (iOS 16.4+), and permission is requested only when the user taps "Turn on notifications".

Manual tick (for debugging; prints counts only): `curl -s -X POST -H "x-cron-secret: $CRON_SECRET" "$SITE_URL/api/internal/reminders"`.
