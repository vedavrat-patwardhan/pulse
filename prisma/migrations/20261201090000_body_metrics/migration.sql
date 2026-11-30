-- CreateEnum
CREATE TYPE "health_metric_type" AS ENUM ('weight', 'body_fat_pct', 'fat_mass', 'skeletal_muscle_mass', 'body_water', 'bmr', 'resting_hr', 'vo2max', 'bp_systolic', 'bp_diastolic', 'custom');

-- CreateEnum
CREATE TYPE "measurement_site" AS ENUM ('waist_navel', 'waist_narrowest', 'chest', 'hips', 'thigh', 'arm', 'neck', 'custom');

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "reminder_prefs" JSONB;

-- CreateTable
CREATE TABLE "health_metric" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "health_metric_type" NOT NULL,
    "custom_key" TEXT,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "measured_at" TIMESTAMPTZ(6) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "device_ref" TEXT,
    "notes" TEXT,
    "external_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "health_metric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "body_measurement" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "site" "measurement_site" NOT NULL,
    "custom_key" TEXT,
    "side" TEXT,
    "value_cm" DOUBLE PRECISION NOT NULL,
    "entered_value" DOUBLE PRECISION NOT NULL,
    "entered_unit" TEXT NOT NULL,
    "measured_at" TIMESTAMPTZ(6) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "external_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "body_measurement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "health_metric_user_id_type_measured_at_idx" ON "health_metric"("user_id", "type", "measured_at");

-- CreateIndex
CREATE UNIQUE INDEX "health_metric_user_id_source_external_id_key" ON "health_metric"("user_id", "source", "external_id");

-- CreateIndex
CREATE INDEX "body_measurement_user_id_site_measured_at_idx" ON "body_measurement"("user_id", "site", "measured_at");

-- CreateIndex
CREATE UNIQUE INDEX "body_measurement_user_id_source_external_id_key" ON "body_measurement"("user_id", "source", "external_id");

-- AddForeignKey
ALTER TABLE "health_metric" ADD CONSTRAINT "health_metric_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "body_measurement" ADD CONSTRAINT "body_measurement_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- CHECK constraints
-- ---------------------------------------------------------------------------
ALTER TABLE "health_metric"
  ADD CONSTRAINT "health_metric_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "health_metric_value_check" CHECK (
    "value" >= 0 OR "type" = 'custom'
  );

ALTER TABLE "body_measurement"
  ADD CONSTRAINT "body_measurement_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "body_measurement_value_cm_check" CHECK ("value_cm" > 0),
  ADD CONSTRAINT "body_measurement_entered_value_check" CHECK ("entered_value" > 0),
  ADD CONSTRAINT "body_measurement_entered_unit_check" CHECK ("entered_unit" IN ('cm', 'in')),
  ADD CONSTRAINT "body_measurement_side_check" CHECK ("side" IS NULL OR "side" IN ('left', 'right'));

-- ---------------------------------------------------------------------------
-- Row level security (defence in depth; Prisma's role bypasses RLS)
-- ---------------------------------------------------------------------------
ALTER TABLE "health_metric" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "body_measurement" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "health_metric_owner" ON "health_metric"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));

CREATE POLICY "body_measurement_owner" ON "body_measurement"
  FOR ALL TO authenticated
  USING ("user_id" = (select auth.uid()))
  WITH CHECK ("user_id" = (select auth.uid()));
