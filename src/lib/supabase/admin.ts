import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, requireSecretKey } from "@/lib/env";

/** Service-role client. Server only; never import from client code or return the key. */
export function createSupabaseAdminClient() {
  return createClient(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL, requireSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
