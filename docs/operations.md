# Operations

## User accounts

PULSE has open self sign-up with email + password and no email verification (no magic links). In the Supabase dashboard, Authentication > Sign In / Providers, "Allow new users to sign up" must be ON and "Confirm email" OFF, so sign-up returns a session immediately. Trade-off: anyone with the URL can register; data isolation keeps accounts separate, and an optional invite code is a possible later addition. There is no email-based password reset, so the owner creates accounts or resets passwords with these commands (they need `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `DATABASE_URL` in `.env.local`):

```bash
pnpm user:create <email> [displayName]   # create a user (email pre-confirmed) + profile and settings
pnpm user:password <email>               # set a new password for an existing user
pnpm user:list                           # email, created, last sign-in, onboarded (no secrets)
```

`user:create` and `user:password` read the password from a hidden interactive prompt (typed twice, minimum 10 characters). It is never taken from arguments or environment variables, and the commands refuse to run without a TTY.
