-- Security hardening for the Phase 2 tables: CHECK constraints, FK to auth.users,
-- and row level security.
--
-- NOTE: Prisma connects with a privileged server-side role that BYPASSES RLS.
-- Ownership is therefore enforced in the application layer (every repository
-- function filters on the verified userId). RLS below is defence in depth, in case
-- supabase-js is ever used directly from a browser with the `authenticated` role.

-- ---------------------------------------------------------------------------
-- Identity: user_profile.id is the Supabase auth user id
-- ---------------------------------------------------------------------------
ALTER TABLE "user_profile"
  ADD CONSTRAINT "user_profile_id_auth_users_fkey"
  FOREIGN KEY ("id") REFERENCES auth.users ("id") ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- CHECK constraints
-- ---------------------------------------------------------------------------
ALTER TABLE "user_profile"
  ADD CONSTRAINT "user_profile_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "user_profile_height_cm_check" CHECK ("height_cm" IS NULL OR "height_cm" BETWEEN 50 AND 260);

ALTER TABLE "user_settings"
  ADD CONSTRAINT "user_settings_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "user_settings_week_starts_on_check" CHECK ("week_starts_on" BETWEEN 0 AND 6),
  ADD CONSTRAINT "user_settings_targets_check" CHECK (
    ("kcal_target" IS NULL OR "kcal_target" BETWEEN 0 AND 10000)
    AND ("protein_min_g" IS NULL OR "protein_min_g" >= 0)
    AND ("protein_max_g" IS NULL OR "protein_max_g" >= 0)
    AND ("fat_min_g" IS NULL OR "fat_min_g" >= 0)
    AND ("fat_max_g" IS NULL OR "fat_max_g" >= 0)
    AND ("fibre_target_g" IS NULL OR "fibre_target_g" >= 0)
    AND ("water_target_ml" IS NULL OR "water_target_ml" >= 0)
    AND ("steps_target" IS NULL OR "steps_target" >= 0)
    AND ("sleep_target_min_min" IS NULL OR "sleep_target_min_min" BETWEEN 0 AND 1440)
    AND ("sleep_target_max_min" IS NULL OR "sleep_target_max_min" BETWEEN 0 AND 1440)
  ),
  ADD CONSTRAINT "user_settings_ranges_check" CHECK (
    ("protein_min_g" IS NULL OR "protein_max_g" IS NULL OR "protein_min_g" <= "protein_max_g")
    AND ("fat_min_g" IS NULL OR "fat_max_g" IS NULL OR "fat_min_g" <= "fat_max_g")
    AND ("sleep_target_min_min" IS NULL OR "sleep_target_max_min" IS NULL OR "sleep_target_min_min" <= "sleep_target_max_min")
  ),
  ADD CONSTRAINT "user_settings_minutes_check" CHECK (
    ("wake_minute" IS NULL OR "wake_minute" BETWEEN 0 AND 2879)
    AND ("bed_minute" IS NULL OR "bed_minute" BETWEEN 0 AND 2879)
    AND ("quiet_hours_start_minute" IS NULL OR "quiet_hours_start_minute" BETWEEN 0 AND 2879)
    AND ("quiet_hours_end_minute" IS NULL OR "quiet_hours_end_minute" BETWEEN 0 AND 2879)
  );

ALTER TABLE "routine_template"
  ADD CONSTRAINT "routine_template_version_check" CHECK ("version" >= 1);

ALTER TABLE "routine_item"
  ADD CONSTRAINT "routine_item_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "routine_item_start_minute_check" CHECK ("start_minute" BETWEEN 0 AND 2879),
  ADD CONSTRAINT "routine_item_duration_min_check" CHECK ("duration_min" > 0 AND "duration_min" <= 2879);

ALTER TABLE "daily_plan"
  ADD CONSTRAINT "daily_plan_version_check" CHECK ("version" >= 1);

ALTER TABLE "planned_activity"
  ADD CONSTRAINT "planned_activity_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "planned_activity_minutes_check" CHECK (
    "planned_start_minute" BETWEEN 0 AND 2879 AND "planned_end_minute" BETWEEN 0 AND 2879
  ),
  ADD CONSTRAINT "planned_activity_end_after_start_check" CHECK ("planned_end_minute" > "planned_start_minute"),
  ADD CONSTRAINT "planned_activity_actual_order_check" CHECK (
    "actual_start_at" IS NULL OR "actual_end_at" IS NULL OR "actual_end_at" >= "actual_start_at"
  ),
  ADD CONSTRAINT "planned_activity_paused_ms_check" CHECK ("paused_ms" >= 0),
  ADD CONSTRAINT "planned_activity_actual_duration_check" CHECK ("actual_duration_min" IS NULL OR "actual_duration_min" >= 0),
  ADD CONSTRAINT "planned_activity_rescheduled_count_check" CHECK ("rescheduled_count" >= 0);

ALTER TABLE "activity_event"
  ADD CONSTRAINT "activity_event_minutes_check" CHECK (
    ("from_start_minute" IS NULL OR "from_start_minute" BETWEEN 0 AND 2879)
    AND ("to_start_minute" IS NULL OR "to_start_minute" BETWEEN 0 AND 2879)
    AND ("from_end_minute" IS NULL OR "from_end_minute" BETWEEN 0 AND 2879)
    AND ("to_end_minute" IS NULL OR "to_end_minute" BETWEEN 0 AND 2879)
  );

ALTER TABLE "sync_metadata"
  ADD CONSTRAINT "sync_metadata_result_version_check" CHECK ("result_version" IS NULL OR "result_version" >= 1);

-- ---------------------------------------------------------------------------
-- Row level security: deny by default, owner-only for role `authenticated`.
-- `(select auth.uid())` lets Postgres evaluate the function once per statement.
-- ---------------------------------------------------------------------------
ALTER TABLE "user_profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "target_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "routine_template" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "routine_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_plan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planned_activity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "activity_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sync_metadata" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sync_conflict" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_profile_owner" ON "user_profile"
  FOR ALL TO authenticated
  USING ("id" = (select auth.uid()))
  WITH CHECK ("id" = (select auth.uid()));

CREATE POLICY "user_settings_owner" ON "user_settings"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "target_history_owner" ON "target_history"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "routine_template_owner" ON "routine_template"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "routine_item_owner" ON "routine_item"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "daily_plan_owner" ON "daily_plan"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "planned_activity_owner" ON "planned_activity"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "activity_event_owner" ON "activity_event"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

-- Audit rows are written by the server only; owners may read their own trail.
CREATE POLICY "audit_log_owner_read" ON "audit_log"
  FOR SELECT TO authenticated
  USING ("user_id" = (select auth.uid()));

CREATE POLICY "sync_metadata_owner" ON "sync_metadata"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "sync_conflict_owner" ON "sync_conflict"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));
