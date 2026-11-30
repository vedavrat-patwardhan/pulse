-- PULSE never uses the Supabase Data API (PostgREST/GraphQL) for application data: every read
-- and write goes through server code using Prisma's privileged role, which enforces ownership,
-- validation and versioning. The publishable key is public, so any signed-in user could
-- otherwise write rows directly via /rest/v1 within their RLS policies, bypassing all app rules
-- (e.g. adding a default serving to a shared app food). Remove that surface entirely.
-- RLS stays enabled as defence in depth. Storage policies (storage schema) are unaffected.

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

-- Future tables created by migrations get no Data API privileges either.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
