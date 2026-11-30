-- CreateEnum
CREATE TYPE "exercise_kind" AS ENUM ('strength', 'cardio', 'asana', 'mobility', 'stretch', 'breathwork');

-- CreateEnum
CREATE TYPE "load_type" AS ENUM ('weight', 'bodyweight', 'assisted', 'time', 'distance');

-- CreateEnum
CREATE TYPE "session_kind" AS ENUM ('gym', 'run', 'yoga', 'mobility', 'breathwork', 'rest');

-- CreateEnum
CREATE TYPE "training_plan_status" AS ENUM ('draft', 'active', 'completed', 'archived');

-- CreateEnum
CREATE TYPE "session_status" AS ENUM ('in_progress', 'completed', 'abandoned');

-- CreateEnum
CREATE TYPE "set_kind" AS ENUM ('warmup', 'working', 'drop', 'failure');

-- CreateEnum
CREATE TYPE "run_environment" AS ENUM ('outdoor', 'treadmill');

-- CreateEnum
CREATE TYPE "run_type" AS ENUM ('easy', 'run_walk', 'tempo', 'long', 'recovery');

-- CreateEnum
CREATE TYPE "interval_type" AS ENUM ('warmup', 'run', 'walk', 'cooldown');

-- CreateEnum
CREATE TYPE "personal_record_type" AS ENUM ('max_weight', 'est_1rm', 'max_reps', 'max_volume_session', 'max_duration', 'fastest_pace');

-- CreateEnum
CREATE TYPE "meal_type" AS ENUM ('breakfast', 'lunch', 'snack', 'dinner', 'other');

-- CreateEnum
CREATE TYPE "food_basis" AS ENUM ('per_100g', 'per_100ml', 'per_piece');

-- CreateEnum
CREATE TYPE "food_data_quality" AS ENUM ('verified', 'label', 'estimate');

-- CreateEnum
CREATE TYPE "entry_unit" AS ENUM ('g', 'ml', 'piece', 'serving');

-- CreateTable
CREATE TABLE "exercise" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "slug" TEXT,
    "name" TEXT NOT NULL,
    "kind" "exercise_kind" NOT NULL,
    "primary_muscles" TEXT[],
    "secondary_muscles" TEXT[],
    "equipment" TEXT,
    "load_type" "load_type" NOT NULL,
    "is_unilateral" BOOLEAN NOT NULL DEFAULT false,
    "default_rest_sec" INTEGER,
    "instructions" TEXT,
    "cautions" TEXT,
    "media_url" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exercise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_plan" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "weeks" INTEGER NOT NULL,
    "status" "training_plan_status" NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_phase" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "week_from" INTEGER NOT NULL,
    "week_to" INTEGER NOT NULL,
    "focus" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_phase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_week" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "phase_id" UUID,
    "week_number" INTEGER NOT NULL,
    "is_deload" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_week_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_week_session" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "week_id" UUID NOT NULL,
    "day_of_week" INTEGER NOT NULL,
    "session_template_id" UUID NOT NULL,
    "prescription" JSONB,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_week_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_template" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "plan_id" UUID,
    "name" TEXT NOT NULL,
    "kind" "session_kind" NOT NULL,
    "target_duration_min" INTEGER,
    "prescription" JSONB,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "session_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_template_exercise" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_template_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "target_sets" INTEGER NOT NULL,
    "target_reps_min" INTEGER,
    "target_reps_max" INTEGER,
    "target_duration_sec" INTEGER,
    "target_rpe" DOUBLE PRECISION,
    "rest_sec" INTEGER NOT NULL DEFAULT 90,
    "progression_rule" JSONB,
    "substitute_ids" UUID[],
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "session_template_exercise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_session" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_template_id" UUID,
    "plan_id" UUID,
    "week_number" INTEGER,
    "kind" "session_kind" NOT NULL,
    "local_date" DATE NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_at" TIMESTAMPTZ(6),
    "paused_ms" INTEGER NOT NULL DEFAULT 0,
    "status" "session_status" NOT NULL DEFAULT 'in_progress',
    "rpe" INTEGER,
    "notes" TEXT,
    "prescription" JSONB,
    "run_environment" "run_environment",
    "run_type" "run_type",
    "distance_m" DOUBLE PRECISION,
    "duration_sec" INTEGER,
    "avg_hr" INTEGER,
    "max_hr" INTEGER,
    "surface" TEXT,
    "discomfort_note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_exercise" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "substituted_from_exercise_id" UUID,
    "target" JSONB,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "session_exercise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise_set" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_exercise_id" UUID NOT NULL,
    "set_index" INTEGER NOT NULL,
    "kind" "set_kind" NOT NULL DEFAULT 'working',
    "reps" INTEGER,
    "weight_kg" DOUBLE PRECISION,
    "duration_sec" INTEGER,
    "distance_m" DOUBLE PRECISION,
    "rpe" DOUBLE PRECISION,
    "completed_at" TIMESTAMPTZ(6) NOT NULL,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exercise_set_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_interval" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "type" "interval_type" NOT NULL,
    "planned_sec" INTEGER NOT NULL,
    "actual_sec" INTEGER,
    "distance_m" DOUBLE PRECISION,
    "avg_hr" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "run_interval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "personal_record" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "type" "personal_record_type" NOT NULL,
    "qualifier" TEXT NOT NULL DEFAULT '',
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "achieved_at" TIMESTAMPTZ(6) NOT NULL,
    "set_id" UUID,
    "session_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "personal_record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_item" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "slug" TEXT,
    "name" TEXT NOT NULL,
    "aliases" TEXT[],
    "brand" TEXT,
    "basis" "food_basis" NOT NULL,
    "kcal" DOUBLE PRECISION NOT NULL,
    "protein_g" DOUBLE PRECISION NOT NULL,
    "carbs_g" DOUBLE PRECISION NOT NULL,
    "fat_g" DOUBLE PRECISION NOT NULL,
    "fibre_g" DOUBLE PRECISION,
    "grams_per_piece" DOUBLE PRECISION,
    "data_quality" "food_data_quality" NOT NULL DEFAULT 'estimate',
    "source" TEXT NOT NULL,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "food_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_serving" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "user_id" UUID,
    "label" TEXT NOT NULL,
    "grams" DOUBLE PRECISION NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "food_serving_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_favourite" (
    "user_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "food_favourite_pkey" PRIMARY KEY ("user_id","food_id")
);

-- CreateTable
CREATE TABLE "saved_recipe" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "yield_servings" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "saved_recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_ingredient" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "serving_id" UUID,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" "entry_unit" NOT NULL,
    "grams" DOUBLE PRECISION NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recipe_ingredient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_meal" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "meal_type" "meal_type",
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "saved_meal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_meal_item" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "saved_meal_id" UUID NOT NULL,
    "food_id" UUID,
    "recipe_id" UUID,
    "serving_id" UUID,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" "entry_unit" NOT NULL,
    "grams" DOUBLE PRECISION,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "saved_meal_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "type" "meal_type" NOT NULL,
    "label" TEXT,
    "logged_at" TIMESTAMPTZ(6) NOT NULL,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "meal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_entry" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "meal_id" UUID NOT NULL,
    "food_id" UUID,
    "recipe_id" UUID,
    "serving_id" UUID,
    "custom_name" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" "entry_unit" NOT NULL,
    "grams" DOUBLE PRECISION,
    "kcal" DOUBLE PRECISION NOT NULL,
    "protein_g" DOUBLE PRECISION NOT NULL,
    "carbs_g" DOUBLE PRECISION NOT NULL,
    "fat_g" DOUBLE PRECISION NOT NULL,
    "fibre_g" DOUBLE PRECISION,
    "is_estimate" BOOLEAN NOT NULL DEFAULT false,
    "logged_at" TIMESTAMPTZ(6) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "meal_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "water_log" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "amount_ml" INTEGER NOT NULL,
    "logged_at" TIMESTAMPTZ(6) NOT NULL,
    "local_date" DATE NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "water_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exercise_slug_key" ON "exercise"("slug");

-- CreateIndex
CREATE INDEX "exercise_user_id_kind_idx" ON "exercise"("user_id", "kind");

-- CreateIndex
CREATE INDEX "training_plan_user_id_status_idx" ON "training_plan"("user_id", "status");

-- CreateIndex
CREATE INDEX "training_phase_user_id_plan_id_idx" ON "training_phase"("user_id", "plan_id");

-- CreateIndex
CREATE INDEX "training_week_user_id_plan_id_idx" ON "training_week"("user_id", "plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "training_week_plan_id_week_number_key" ON "training_week"("plan_id", "week_number");

-- CreateIndex
CREATE INDEX "training_week_session_user_id_week_id_idx" ON "training_week_session"("user_id", "week_id");

-- CreateIndex
CREATE UNIQUE INDEX "training_week_session_week_id_day_of_week_session_template__key" ON "training_week_session"("week_id", "day_of_week", "session_template_id");

-- CreateIndex
CREATE INDEX "session_template_user_id_plan_id_idx" ON "session_template"("user_id", "plan_id");

-- CreateIndex
CREATE INDEX "session_template_exercise_user_id_session_template_id_order_idx" ON "session_template_exercise"("user_id", "session_template_id", "order");

-- CreateIndex
CREATE INDEX "training_session_user_id_local_date_idx" ON "training_session"("user_id", "local_date");

-- CreateIndex
CREATE INDEX "training_session_user_id_kind_started_at_idx" ON "training_session"("user_id", "kind", "started_at");

-- CreateIndex
CREATE INDEX "session_exercise_user_id_session_id_order_idx" ON "session_exercise"("user_id", "session_id", "order");

-- CreateIndex
CREATE INDEX "session_exercise_user_id_exercise_id_idx" ON "session_exercise"("user_id", "exercise_id");

-- CreateIndex
CREATE INDEX "exercise_set_user_id_session_exercise_id_set_index_idx" ON "exercise_set"("user_id", "session_exercise_id", "set_index");

-- CreateIndex
CREATE INDEX "run_interval_user_id_session_id_order_idx" ON "run_interval"("user_id", "session_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "personal_record_user_id_exercise_id_type_qualifier_key" ON "personal_record"("user_id", "exercise_id", "type", "qualifier");

-- CreateIndex
CREATE UNIQUE INDEX "food_item_slug_key" ON "food_item"("slug");

-- CreateIndex
CREATE INDEX "food_item_user_id_name_idx" ON "food_item"("user_id", "name");

-- CreateIndex
CREATE INDEX "food_serving_food_id_idx" ON "food_serving"("food_id");

-- CreateIndex
CREATE INDEX "saved_recipe_user_id_name_idx" ON "saved_recipe"("user_id", "name");

-- CreateIndex
CREATE INDEX "recipe_ingredient_user_id_recipe_id_idx" ON "recipe_ingredient"("user_id", "recipe_id");

-- CreateIndex
CREATE INDEX "saved_meal_user_id_name_idx" ON "saved_meal"("user_id", "name");

-- CreateIndex
CREATE INDEX "saved_meal_item_user_id_saved_meal_id_idx" ON "saved_meal_item"("user_id", "saved_meal_id");

-- CreateIndex
CREATE INDEX "meal_user_id_local_date_idx" ON "meal"("user_id", "local_date");

-- CreateIndex
CREATE INDEX "meal_entry_user_id_meal_id_idx" ON "meal_entry"("user_id", "meal_id");

-- CreateIndex
CREATE INDEX "meal_entry_user_id_food_id_logged_at_idx" ON "meal_entry"("user_id", "food_id", "logged_at");

-- CreateIndex
CREATE INDEX "water_log_user_id_local_date_idx" ON "water_log"("user_id", "local_date");

-- AddForeignKey
ALTER TABLE "planned_activity" ADD CONSTRAINT "planned_activity_training_session_id_fkey" FOREIGN KEY ("training_session_id") REFERENCES "training_session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_activity" ADD CONSTRAINT "planned_activity_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_plan" ADD CONSTRAINT "training_plan_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_phase" ADD CONSTRAINT "training_phase_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_phase" ADD CONSTRAINT "training_phase_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "training_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_week" ADD CONSTRAINT "training_week_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_week" ADD CONSTRAINT "training_week_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "training_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_week" ADD CONSTRAINT "training_week_phase_id_fkey" FOREIGN KEY ("phase_id") REFERENCES "training_phase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_week_session" ADD CONSTRAINT "training_week_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_week_session" ADD CONSTRAINT "training_week_session_week_id_fkey" FOREIGN KEY ("week_id") REFERENCES "training_week"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_week_session" ADD CONSTRAINT "training_week_session_session_template_id_fkey" FOREIGN KEY ("session_template_id") REFERENCES "session_template"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_template" ADD CONSTRAINT "session_template_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_template" ADD CONSTRAINT "session_template_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "training_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_template_exercise" ADD CONSTRAINT "session_template_exercise_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_template_exercise" ADD CONSTRAINT "session_template_exercise_session_template_id_fkey" FOREIGN KEY ("session_template_id") REFERENCES "session_template"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_template_exercise" ADD CONSTRAINT "session_template_exercise_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_session" ADD CONSTRAINT "training_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_session" ADD CONSTRAINT "training_session_session_template_id_fkey" FOREIGN KEY ("session_template_id") REFERENCES "session_template"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_session" ADD CONSTRAINT "training_session_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "training_plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_exercise" ADD CONSTRAINT "session_exercise_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_exercise" ADD CONSTRAINT "session_exercise_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "training_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_exercise" ADD CONSTRAINT "session_exercise_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_exercise" ADD CONSTRAINT "session_exercise_substituted_from_exercise_id_fkey" FOREIGN KEY ("substituted_from_exercise_id") REFERENCES "exercise"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_set" ADD CONSTRAINT "exercise_set_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_set" ADD CONSTRAINT "exercise_set_session_exercise_id_fkey" FOREIGN KEY ("session_exercise_id") REFERENCES "session_exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_interval" ADD CONSTRAINT "run_interval_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_interval" ADD CONSTRAINT "run_interval_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "training_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "exercise_set"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_record" ADD CONSTRAINT "personal_record_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "training_session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_item" ADD CONSTRAINT "food_item_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_serving" ADD CONSTRAINT "food_serving_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_serving" ADD CONSTRAINT "food_serving_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_favourite" ADD CONSTRAINT "food_favourite_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_favourite" ADD CONSTRAINT "food_favourite_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_recipe" ADD CONSTRAINT "saved_recipe_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "saved_recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_serving_id_fkey" FOREIGN KEY ("serving_id") REFERENCES "food_serving"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_meal" ADD CONSTRAINT "saved_meal_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_meal_item" ADD CONSTRAINT "saved_meal_item_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_meal_item" ADD CONSTRAINT "saved_meal_item_saved_meal_id_fkey" FOREIGN KEY ("saved_meal_id") REFERENCES "saved_meal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_meal_item" ADD CONSTRAINT "saved_meal_item_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_meal_item" ADD CONSTRAINT "saved_meal_item_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "saved_recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_meal_item" ADD CONSTRAINT "saved_meal_item_serving_id_fkey" FOREIGN KEY ("serving_id") REFERENCES "food_serving"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal" ADD CONSTRAINT "meal_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_entry" ADD CONSTRAINT "meal_entry_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_entry" ADD CONSTRAINT "meal_entry_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_entry" ADD CONSTRAINT "meal_entry_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "food_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_entry" ADD CONSTRAINT "meal_entry_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "saved_recipe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_entry" ADD CONSTRAINT "meal_entry_serving_id_fkey" FOREIGN KEY ("serving_id") REFERENCES "food_serving"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "water_log" ADD CONSTRAINT "water_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Security: CHECK constraints + RLS (Prisma's role bypasses RLS; app layer enforces
-- ownership; this is defence in depth for direct supabase-js access).
-- ---------------------------------------------------------------------------
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "exercise_rest_check" CHECK ("default_rest_sec" IS NULL OR "default_rest_sec" BETWEEN 0 AND 3600);
ALTER TABLE "training_plan" ADD CONSTRAINT "training_plan_weeks_check" CHECK ("weeks" BETWEEN 1 AND 104),
  ADD CONSTRAINT "training_plan_version_check" CHECK ("version" >= 1);
ALTER TABLE "training_phase" ADD CONSTRAINT "training_phase_weeks_check" CHECK ("week_from" >= 1 AND "week_to" >= "week_from");
ALTER TABLE "training_week" ADD CONSTRAINT "training_week_number_check" CHECK ("week_number" >= 1);
ALTER TABLE "training_week_session" ADD CONSTRAINT "training_week_session_dow_check" CHECK ("day_of_week" BETWEEN 0 AND 6);
ALTER TABLE "session_template" ADD CONSTRAINT "session_template_duration_check" CHECK ("target_duration_min" IS NULL OR "target_duration_min" BETWEEN 1 AND 600),
  ADD CONSTRAINT "session_template_version_check" CHECK ("version" >= 1);
ALTER TABLE "session_template_exercise" ADD CONSTRAINT "ste_targets_check" CHECK (
    "target_sets" BETWEEN 1 AND 20 AND "rest_sec" BETWEEN 0 AND 3600
    AND ("target_reps_min" IS NULL OR "target_reps_min" >= 0)
    AND ("target_reps_max" IS NULL OR "target_reps_min" IS NULL OR "target_reps_max" >= "target_reps_min")
    AND ("target_duration_sec" IS NULL OR "target_duration_sec" >= 0)
    AND ("target_rpe" IS NULL OR "target_rpe" BETWEEN 1 AND 10));
ALTER TABLE "training_session" ADD CONSTRAINT "training_session_times_check" CHECK ("ended_at" IS NULL OR "ended_at" >= "started_at"),
  ADD CONSTRAINT "training_session_values_check" CHECK (
    "paused_ms" >= 0 AND ("rpe" IS NULL OR "rpe" BETWEEN 1 AND 10)
    AND ("distance_m" IS NULL OR "distance_m" >= 0) AND ("duration_sec" IS NULL OR "duration_sec" >= 0)
    AND ("avg_hr" IS NULL OR "avg_hr" BETWEEN 20 AND 250) AND ("max_hr" IS NULL OR "max_hr" BETWEEN 20 AND 250)),
  ADD CONSTRAINT "training_session_version_check" CHECK ("version" >= 1);
ALTER TABLE "exercise_set" ADD CONSTRAINT "exercise_set_values_check" CHECK (
    "set_index" >= 0 AND ("reps" IS NULL OR "reps" >= 0) AND ("weight_kg" IS NULL OR "weight_kg" >= 0)
    AND ("duration_sec" IS NULL OR "duration_sec" >= 0) AND ("distance_m" IS NULL OR "distance_m" >= 0)
    AND ("rpe" IS NULL OR "rpe" BETWEEN 1 AND 10)),
  ADD CONSTRAINT "exercise_set_version_check" CHECK ("version" >= 1);
ALTER TABLE "run_interval" ADD CONSTRAINT "run_interval_values_check" CHECK (
    "planned_sec" >= 0 AND ("actual_sec" IS NULL OR "actual_sec" >= 0) AND ("distance_m" IS NULL OR "distance_m" >= 0));
ALTER TABLE "food_item" ADD CONSTRAINT "food_item_macros_check" CHECK (
    "kcal" >= 0 AND "protein_g" >= 0 AND "carbs_g" >= 0 AND "fat_g" >= 0
    AND ("fibre_g" IS NULL OR "fibre_g" >= 0) AND ("grams_per_piece" IS NULL OR "grams_per_piece" > 0)),
  ADD CONSTRAINT "food_item_version_check" CHECK ("version" >= 1);
ALTER TABLE "food_serving" ADD CONSTRAINT "food_serving_grams_check" CHECK ("grams" > 0);
ALTER TABLE "saved_recipe" ADD CONSTRAINT "saved_recipe_yield_check" CHECK ("yield_servings" > 0);
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_qty_check" CHECK ("quantity" > 0 AND "grams" >= 0);
ALTER TABLE "saved_meal_item" ADD CONSTRAINT "saved_meal_item_qty_check" CHECK ("quantity" > 0 AND ("grams" IS NULL OR "grams" >= 0)),
  ADD CONSTRAINT "saved_meal_item_source_check" CHECK (num_nonnulls("food_id", "recipe_id") = 1);
ALTER TABLE "meal_entry" ADD CONSTRAINT "meal_entry_values_check" CHECK (
    "quantity" > 0 AND ("grams" IS NULL OR "grams" >= 0) AND "kcal" >= 0 AND "protein_g" >= 0
    AND "carbs_g" >= 0 AND "fat_g" >= 0 AND ("fibre_g" IS NULL OR "fibre_g" >= 0)),
  ADD CONSTRAINT "meal_entry_source_check" CHECK ("food_id" IS NOT NULL OR "recipe_id" IS NOT NULL OR "custom_name" IS NOT NULL),
  ADD CONSTRAINT "meal_entry_version_check" CHECK ("version" >= 1);
ALTER TABLE "water_log" ADD CONSTRAINT "water_log_amount_check" CHECK ("amount_ml" BETWEEN 1 AND 3000),
  ADD CONSTRAINT "water_log_version_check" CHECK ("version" >= 1);

ALTER TABLE "training_plan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_phase" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_week" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_week_session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "session_template" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "session_template_exercise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "training_session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "session_exercise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exercise_set" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "run_interval" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "personal_record" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_favourite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_recipe" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_ingredient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_meal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_meal_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_entry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "water_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exercise" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_serving" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "training_plan_owner" ON "training_plan"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "training_phase_owner" ON "training_phase"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "training_week_owner" ON "training_week"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "training_week_session_owner" ON "training_week_session"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "session_template_owner" ON "session_template"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "session_template_exercise_owner" ON "session_template_exercise"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "training_session_owner" ON "training_session"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "session_exercise_owner" ON "session_exercise"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "exercise_set_owner" ON "exercise_set"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "run_interval_owner" ON "run_interval"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "personal_record_owner" ON "personal_record"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "food_favourite_owner" ON "food_favourite"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "saved_recipe_owner" ON "saved_recipe"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "recipe_ingredient_owner" ON "recipe_ingredient"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "saved_meal_owner" ON "saved_meal"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "saved_meal_item_owner" ON "saved_meal_item"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "meal_owner" ON "meal"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "meal_entry_owner" ON "meal_entry"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "water_log_owner" ON "water_log"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

-- App-provided rows (user_id NULL) are readable by every signed-in user; writes are owner-only.
CREATE POLICY "exercise_read" ON "exercise"
  FOR SELECT TO authenticated
  USING ("user_id" IS NULL OR "user_id" = (select auth.uid()));
CREATE POLICY "exercise_owner_write" ON "exercise"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

-- App-provided rows (user_id NULL) are readable by every signed-in user; writes are owner-only.
CREATE POLICY "food_item_read" ON "food_item"
  FOR SELECT TO authenticated
  USING ("user_id" IS NULL OR "user_id" = (select auth.uid()));
CREATE POLICY "food_item_owner_write" ON "food_item"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

-- App-provided rows (user_id NULL) are readable by every signed-in user; writes are owner-only.
CREATE POLICY "food_serving_read" ON "food_serving"
  FOR SELECT TO authenticated
  USING ("user_id" IS NULL OR "user_id" = (select auth.uid()));
CREATE POLICY "food_serving_owner_write" ON "food_serving"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

