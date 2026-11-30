-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "sex" AS ENUM ('male', 'female', 'other');

-- CreateEnum
CREATE TYPE "diet_pattern" AS ENUM ('eggetarian', 'vegetarian', 'vegan', 'non_vegetarian', 'pescatarian', 'other');

-- CreateEnum
CREATE TYPE "routine_category" AS ENUM ('wake', 'hydration', 'breathwork', 'mobility', 'gym', 'run', 'yoga', 'meal', 'work', 'walk', 'wind_down', 'sleep', 'check_in', 'custom');

-- CreateEnum
CREATE TYPE "activity_status" AS ENUM ('upcoming', 'in_progress', 'paused', 'completed', 'skipped');

-- CreateEnum
CREATE TYPE "activity_event_type" AS ENUM ('started', 'paused', 'resumed', 'completed', 'skipped', 'rescheduled', 'reopened', 'time_corrected', 'note');

-- CreateEnum
CREATE TYPE "activity_event_reason" AS ENUM ('late_wake', 'overran', 'manual');

-- CreateEnum
CREATE TYPE "audit_action" AS ENUM ('create', 'update', 'delete', 'restore', 'conflict_resolved', 'token_create', 'token_revoke', 'token_rotate');

-- CreateEnum
CREATE TYPE "audit_actor" AS ENUM ('user', 'sync', 'system', 'api');

-- CreateEnum
CREATE TYPE "sync_result_status" AS ENUM ('applied', 'conflict', 'rejected');

-- CreateEnum
CREATE TYPE "sync_resolution" AS ENUM ('kept_server', 'kept_client', 'merged');

-- CreateTable
CREATE TABLE "user_profile" (
    "id" UUID NOT NULL,
    "display_name" TEXT,
    "birth_date" DATE,
    "height_cm" DOUBLE PRECISION,
    "sex" "sex",
    "goals" TEXT[],
    "lifestyle" JSONB,
    "diet_pattern" "diet_pattern",
    "diet_notes" TEXT,
    "exercise_considerations" TEXT,
    "onboarded_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "unit_prefs" JSONB NOT NULL DEFAULT '{"length": "cm", "weight": "kg"}',
    "week_starts_on" INTEGER NOT NULL DEFAULT 1,
    "kcal_target" INTEGER,
    "protein_min_g" INTEGER,
    "protein_max_g" INTEGER,
    "fat_min_g" INTEGER,
    "fat_max_g" INTEGER,
    "fibre_target_g" INTEGER,
    "water_target_ml" INTEGER,
    "steps_target" INTEGER,
    "sleep_target_min_min" INTEGER,
    "sleep_target_max_min" INTEGER,
    "wake_minute" INTEGER,
    "bed_minute" INTEGER,
    "quiet_hours_start_minute" INTEGER,
    "quiet_hours_end_minute" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "target_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "target_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routine_template" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "recurrence" JSONB NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "routine_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routine_item" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" "routine_category" NOT NULL,
    "start_minute" INTEGER NOT NULL,
    "duration_min" INTEGER NOT NULL,
    "is_fixed" BOOLEAN NOT NULL DEFAULT false,
    "is_optional" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT,
    "links" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "routine_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_plan" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "source_template_id" UUID,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planned_activity" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "daily_plan_id" UUID NOT NULL,
    "routine_item_id" UUID,
    "title" TEXT NOT NULL,
    "category" "routine_category" NOT NULL,
    "planned_start_minute" INTEGER NOT NULL,
    "planned_end_minute" INTEGER NOT NULL,
    "is_fixed" BOOLEAN NOT NULL DEFAULT false,
    "is_optional" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT,
    "status" "activity_status" NOT NULL DEFAULT 'upcoming',
    "actual_start_at" TIMESTAMPTZ(6),
    "actual_end_at" TIMESTAMPTZ(6),
    "paused_ms" INTEGER NOT NULL DEFAULT 0,
    "actual_duration_min" INTEGER,
    "duration_overridden" BOOLEAN NOT NULL DEFAULT false,
    "training_session_id" UUID,
    "meal_id" UUID,
    "notes" TEXT,
    "rescheduled_count" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "planned_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_event" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "type" "activity_event_type" NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "from_start_minute" INTEGER,
    "to_start_minute" INTEGER,
    "from_end_minute" INTEGER,
    "to_end_minute" INTEGER,
    "reason" "activity_event_reason",
    "batch_id" UUID,
    "payload" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID,
    "action" "audit_action" NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "actor" "audit_actor" NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_metadata" (
    "op_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "applied_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result_version" INTEGER,
    "result_status" "sync_result_status" NOT NULL,

    CONSTRAINT "sync_metadata_pkey" PRIMARY KEY ("op_id")
);

-- CreateTable
CREATE TABLE "sync_conflict" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "client_payload" JSONB NOT NULL,
    "server_snapshot" JSONB NOT NULL,
    "detected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),
    "resolution" "sync_resolution",

    CONSTRAINT "sync_conflict_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_settings_user_id_key" ON "user_settings"("user_id");

-- CreateIndex
CREATE INDEX "target_history_user_id_effective_from_idx" ON "target_history"("user_id", "effective_from");

-- CreateIndex
CREATE INDEX "routine_template_user_id_active_idx" ON "routine_template"("user_id", "active");

-- CreateIndex
CREATE INDEX "routine_item_user_id_template_id_start_minute_idx" ON "routine_item"("user_id", "template_id", "start_minute");

-- CreateIndex
CREATE INDEX "daily_plan_source_template_id_idx" ON "daily_plan"("source_template_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_plan_user_id_local_date_key" ON "daily_plan"("user_id", "local_date");

-- CreateIndex
CREATE INDEX "planned_activity_user_id_daily_plan_id_planned_start_minute_idx" ON "planned_activity"("user_id", "daily_plan_id", "planned_start_minute");

-- CreateIndex
CREATE INDEX "planned_activity_routine_item_id_idx" ON "planned_activity"("routine_item_id");

-- CreateIndex
CREATE INDEX "activity_event_user_id_activity_id_at_idx" ON "activity_event"("user_id", "activity_id", "at");

-- CreateIndex
CREATE INDEX "activity_event_user_id_batch_id_idx" ON "activity_event"("user_id", "batch_id");

-- CreateIndex
CREATE INDEX "audit_log_user_id_at_idx" ON "audit_log"("user_id", "at");

-- CreateIndex
CREATE INDEX "audit_log_user_id_entity_entity_id_at_idx" ON "audit_log"("user_id", "entity", "entity_id", "at");

-- CreateIndex
CREATE INDEX "sync_metadata_user_id_entity_entity_id_idx" ON "sync_metadata"("user_id", "entity", "entity_id");

-- CreateIndex
CREATE INDEX "sync_metadata_user_id_applied_at_idx" ON "sync_metadata"("user_id", "applied_at");

-- CreateIndex
CREATE INDEX "sync_conflict_user_id_resolved_at_idx" ON "sync_conflict"("user_id", "resolved_at");

-- CreateIndex
CREATE INDEX "sync_conflict_user_id_entity_entity_id_idx" ON "sync_conflict"("user_id", "entity", "entity_id");

-- AddForeignKey
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "target_history" ADD CONSTRAINT "target_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_template" ADD CONSTRAINT "routine_template_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_item" ADD CONSTRAINT "routine_item_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routine_item" ADD CONSTRAINT "routine_item_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "routine_template"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plan" ADD CONSTRAINT "daily_plan_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_plan" ADD CONSTRAINT "daily_plan_source_template_id_fkey" FOREIGN KEY ("source_template_id") REFERENCES "routine_template"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_activity" ADD CONSTRAINT "planned_activity_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_activity" ADD CONSTRAINT "planned_activity_daily_plan_id_fkey" FOREIGN KEY ("daily_plan_id") REFERENCES "daily_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_activity" ADD CONSTRAINT "planned_activity_routine_item_id_fkey" FOREIGN KEY ("routine_item_id") REFERENCES "routine_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_event" ADD CONSTRAINT "activity_event_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_event" ADD CONSTRAINT "activity_event_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "planned_activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_metadata" ADD CONSTRAINT "sync_metadata_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflict" ADD CONSTRAINT "sync_conflict_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
