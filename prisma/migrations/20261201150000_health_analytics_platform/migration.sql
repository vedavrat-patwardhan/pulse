-- CreateEnum
CREATE TYPE "pain_side" AS ENUM ('left', 'right', 'both', 'na');

-- CreateEnum
CREATE TYPE "pain_type" AS ENUM ('sharp', 'dull', 'ache', 'burning', 'tightness', 'tingling', 'other');

-- CreateEnum
CREATE TYPE "pain_trigger" AS ENUM ('run', 'gym', 'yoga', 'sitting', 'walking', 'other');

-- CreateEnum
CREATE TYPE "photo_pose" AS ENUM ('front', 'side', 'back', 'other');

-- CreateEnum
CREATE TYPE "reminder_kind" AS ENUM ('wake', 'workout', 'meal', 'water', 'walk', 'mobility', 'eye_rest', 'movement', 'sleep', 'check_in', 'assessment');

-- CreateTable
CREATE TABLE "sleep_log" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "wake_date" DATE NOT NULL,
    "bedtime_at" TIMESTAMPTZ(6) NOT NULL,
    "sleep_onset_at" TIMESTAMPTZ(6),
    "wake_at" TIMESTAMPTZ(6) NOT NULL,
    "out_of_bed_at" TIMESTAMPTZ(6),
    "awakenings" INTEGER,
    "quality" INTEGER,
    "duration_min" INTEGER NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "external_id" TEXT,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sleep_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_check_in" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "energy" INTEGER,
    "mood" INTEGER,
    "stress" INTEGER,
    "soreness" INTEGER,
    "fatigue" INTEGER,
    "motivation" INTEGER,
    "recovery" INTEGER,
    "notes" TEXT,
    "checked_in_at" TIMESTAMPTZ(6) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_check_in_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pain_log" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "local_date" DATE NOT NULL,
    "body_area" TEXT NOT NULL,
    "side" "pain_side" NOT NULL DEFAULT 'na',
    "intensity" INTEGER NOT NULL,
    "type" "pain_type" NOT NULL,
    "trigger" "pain_trigger",
    "training_session_id" UUID,
    "duration_min" INTEGER,
    "affects_movement" BOOLEAN NOT NULL DEFAULT false,
    "resolved_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pain_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "progress_photo" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "storage_path" TEXT NOT NULL,
    "taken_at" TIMESTAMPTZ(6) NOT NULL,
    "local_date" DATE NOT NULL,
    "pose" "photo_pose" NOT NULL DEFAULT 'front',
    "width_px" INTEGER,
    "height_px" INTEGER,
    "bytes" INTEGER,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "progress_photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_log" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "steps" INTEGER NOT NULL,
    "active_minutes" INTEGER,
    "walking_minutes" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "step_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_schedule" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" UUID,
    "week_number" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assessment_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fitness_assessment" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "schedule_id" UUID,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "local_date" DATE NOT NULL,
    "conditions" JSONB,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fitness_assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_result" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "test" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assessment_result_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_summary" (
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "planned_count" INTEGER NOT NULL DEFAULT 0,
    "completed_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "kcal" DOUBLE PRECISION,
    "protein_g" DOUBLE PRECISION,
    "carbs_g" DOUBLE PRECISION,
    "fat_g" DOUBLE PRECISION,
    "fibre_g" DOUBLE PRECISION,
    "water_ml" INTEGER,
    "sleep_min" INTEGER,
    "steps" INTEGER,
    "training_min" INTEGER,
    "training_volume_kg" DOUBLE PRECISION,
    "run_distance_m" DOUBLE PRECISION,
    "run_duration_sec" INTEGER,
    "check_in_avg" DOUBLE PRECISION,
    "weight_kg" DOUBLE PRECISION,
    "pain_max" INTEGER,
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_summary_pkey" PRIMARY KEY ("user_id","local_date")
);

-- CreateTable
CREATE TABLE "reminder_rule" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "reminder_kind" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "schedule" JSONB NOT NULL,
    "respect_quiet_hours" BOOLEAN NOT NULL DEFAULT true,
    "snoozed_until" TIMESTAMPTZ(6),
    "last_sent_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reminder_rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscription" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "user_agent" TEXT,
    "last_success_at" TIMESTAMPTZ(6),
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "push_subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_token" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "scopes" TEXT[],
    "expires_at" TIMESTAMPTZ(6),
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "rotated_from_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "api_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_access_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_id" UUID NOT NULL,
    "route" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "ip_hash" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_access_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_window" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(6) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "rate_limit_window_pkey" PRIMARY KEY ("key","window_start")
);

-- CreateIndex
CREATE UNIQUE INDEX "sleep_log_user_id_wake_date_key" ON "sleep_log"("user_id", "wake_date");

-- CreateIndex
CREATE UNIQUE INDEX "daily_check_in_user_id_local_date_key" ON "daily_check_in"("user_id", "local_date");

-- CreateIndex
CREATE INDEX "pain_log_user_id_body_area_occurred_at_idx" ON "pain_log"("user_id", "body_area", "occurred_at");

-- CreateIndex
CREATE INDEX "pain_log_user_id_local_date_idx" ON "pain_log"("user_id", "local_date");

-- CreateIndex
CREATE UNIQUE INDEX "progress_photo_storage_path_key" ON "progress_photo"("storage_path");

-- CreateIndex
CREATE INDEX "progress_photo_user_id_local_date_idx" ON "progress_photo"("user_id", "local_date");

-- CreateIndex
CREATE UNIQUE INDEX "step_log_user_id_local_date_source_key" ON "step_log"("user_id", "local_date", "source");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_schedule_user_id_plan_id_week_number_key" ON "assessment_schedule"("user_id", "plan_id", "week_number");

-- CreateIndex
CREATE INDEX "fitness_assessment_user_id_local_date_idx" ON "fitness_assessment"("user_id", "local_date");

-- CreateIndex
CREATE INDEX "assessment_result_user_id_test_idx" ON "assessment_result"("user_id", "test");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_result_assessment_id_test_key" ON "assessment_result"("assessment_id", "test");

-- CreateIndex
CREATE INDEX "reminder_rule_user_id_enabled_idx" ON "reminder_rule"("user_id", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscription_endpoint_key" ON "push_subscription"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscription_user_id_idx" ON "push_subscription"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_token_token_hash_key" ON "api_token"("token_hash");

-- CreateIndex
CREATE INDEX "api_token_user_id_idx" ON "api_token"("user_id");

-- CreateIndex
CREATE INDEX "api_access_log_user_id_at_idx" ON "api_access_log"("user_id", "at");

-- CreateIndex
CREATE INDEX "api_access_log_token_id_at_idx" ON "api_access_log"("token_id", "at");

-- AddForeignKey
ALTER TABLE "sleep_log" ADD CONSTRAINT "sleep_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_check_in" ADD CONSTRAINT "daily_check_in_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pain_log" ADD CONSTRAINT "pain_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pain_log" ADD CONSTRAINT "pain_log_training_session_id_fkey" FOREIGN KEY ("training_session_id") REFERENCES "training_session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progress_photo" ADD CONSTRAINT "progress_photo_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_log" ADD CONSTRAINT "step_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_schedule" ADD CONSTRAINT "assessment_schedule_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_schedule" ADD CONSTRAINT "assessment_schedule_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "training_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_assessment" ADD CONSTRAINT "fitness_assessment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fitness_assessment" ADD CONSTRAINT "fitness_assessment_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "assessment_schedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_result" ADD CONSTRAINT "assessment_result_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_result" ADD CONSTRAINT "assessment_result_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "fitness_assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_summary" ADD CONSTRAINT "daily_summary_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_rule" ADD CONSTRAINT "reminder_rule_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_token" ADD CONSTRAINT "api_token_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_access_log" ADD CONSTRAINT "api_access_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_access_log" ADD CONSTRAINT "api_access_log_token_id_fkey" FOREIGN KEY ("token_id") REFERENCES "api_token"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Security: CHECK constraints, RLS, private storage bucket for progress photos.
-- Prisma's role bypasses RLS; the app layer enforces ownership. Defence in depth.
-- ---------------------------------------------------------------------------
ALTER TABLE "sleep_log" ADD CONSTRAINT "sleep_log_values_check" CHECK (
    "wake_at" > "bedtime_at" AND "wake_at" - "bedtime_at" <= interval '24 hours'
    AND ("sleep_onset_at" IS NULL OR ("sleep_onset_at" >= "bedtime_at" AND "sleep_onset_at" <= "wake_at"))
    AND ("out_of_bed_at" IS NULL OR "out_of_bed_at" >= "wake_at")
    AND ("awakenings" IS NULL OR "awakenings" BETWEEN 0 AND 50)
    AND ("quality" IS NULL OR "quality" BETWEEN 1 AND 5)
    AND "duration_min" BETWEEN 0 AND 1440 AND "version" >= 1);
ALTER TABLE "daily_check_in" ADD CONSTRAINT "daily_check_in_scales_check" CHECK (
    ("energy" IS NULL OR "energy" BETWEEN 1 AND 5) AND ("mood" IS NULL OR "mood" BETWEEN 1 AND 5)
    AND ("stress" IS NULL OR "stress" BETWEEN 1 AND 5) AND ("soreness" IS NULL OR "soreness" BETWEEN 1 AND 5)
    AND ("fatigue" IS NULL OR "fatigue" BETWEEN 1 AND 5) AND ("motivation" IS NULL OR "motivation" BETWEEN 1 AND 5)
    AND ("recovery" IS NULL OR "recovery" BETWEEN 1 AND 5) AND "version" >= 1);
ALTER TABLE "pain_log" ADD CONSTRAINT "pain_log_values_check" CHECK (
    "intensity" BETWEEN 0 AND 10 AND ("duration_min" IS NULL OR "duration_min" >= 0)
    AND "body_area" IN ('neck','shoulder','upper_back','lower_back','elbow','wrist','hip','glute','hamstring','quad','knee','shin','calf','ankle','foot_arch','heel','other')
    AND ("resolved_at" IS NULL OR "resolved_at" >= "occurred_at") AND "version" >= 1);
ALTER TABLE "progress_photo" ADD CONSTRAINT "progress_photo_values_check" CHECK (
    ("width_px" IS NULL OR "width_px" > 0) AND ("height_px" IS NULL OR "height_px" > 0)
    AND ("bytes" IS NULL OR "bytes" > 0) AND "storage_path" LIKE 'photos/%' AND "version" >= 1);
ALTER TABLE "step_log" ADD CONSTRAINT "step_log_values_check" CHECK (
    "steps" BETWEEN 0 AND 200000 AND ("active_minutes" IS NULL OR "active_minutes" BETWEEN 0 AND 1440)
    AND ("walking_minutes" IS NULL OR "walking_minutes" BETWEEN 0 AND 1440) AND "version" >= 1);
ALTER TABLE "assessment_schedule" ADD CONSTRAINT "assessment_schedule_week_check" CHECK ("week_number" BETWEEN 0 AND 104);
ALTER TABLE "reminder_rule" ADD CONSTRAINT "reminder_rule_version_check" CHECK ("version" >= 1);
ALTER TABLE "rate_limit_window" ADD CONSTRAINT "rate_limit_window_count_check" CHECK ("count" >= 0);

ALTER TABLE "sleep_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_check_in" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pain_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "progress_photo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "step_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assessment_schedule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fitness_assessment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assessment_result" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminder_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_summary" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "api_token" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "api_access_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_window" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sleep_log_owner" ON "sleep_log"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "daily_check_in_owner" ON "daily_check_in"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "pain_log_owner" ON "pain_log"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "progress_photo_owner" ON "progress_photo"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "step_log_owner" ON "step_log"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "assessment_schedule_owner" ON "assessment_schedule"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "fitness_assessment_owner" ON "fitness_assessment"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "assessment_result_owner" ON "assessment_result"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "reminder_rule_owner" ON "reminder_rule"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "push_subscription_owner" ON "push_subscription"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

-- Server-written; owners may only read their own rows.
CREATE POLICY "daily_summary_owner_read" ON "daily_summary"
  FOR SELECT TO authenticated
  USING ("user_id" = (select auth.uid()));

-- Server-written; owners may only read their own rows.
CREATE POLICY "api_token_owner_read" ON "api_token"
  FOR SELECT TO authenticated
  USING ("user_id" = (select auth.uid()));

-- Server-written; owners may only read their own rows.
CREATE POLICY "api_access_log_owner_read" ON "api_access_log"
  FOR SELECT TO authenticated
  USING ("user_id" = (select auth.uid()));

-- rate_limit_window: RLS on with no policies = server-only.

-- Private bucket for progress photos. Objects live at photos/{userId}/{photoId}.jpg.
-- The app serves them only through short-lived signed URLs created server-side.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('progress-photos', 'progress-photos', false, 10485760, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE POLICY "progress_photos_owner_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'progress-photos' AND (storage.foldername(name))[1] = 'photos'
         AND (storage.foldername(name))[2] = (select auth.uid())::text);
CREATE POLICY "progress_photos_owner_write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'progress-photos' AND (storage.foldername(name))[1] = 'photos'
              AND (storage.foldername(name))[2] = (select auth.uid())::text);
CREATE POLICY "progress_photos_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'progress-photos' AND (storage.foldername(name))[1] = 'photos'
         AND (storage.foldername(name))[2] = (select auth.uid())::text);

