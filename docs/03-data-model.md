# 03 — Data Model

Conventions for **every** table unless noted:
- `id uuid PK`. Client-generated (UUIDv7) for anything that can be created offline, server default otherwise.
- `userId uuid NOT NULL → UserProfile.id ON DELETE CASCADE`, indexed (first column of most composite indexes).
- `createdAt timestamptz default now()`, `updatedAt timestamptz` (Prisma `@updatedAt`).
- Editable records: `version int default 1` (optimistic concurrency) and `deletedAt timestamptz null` (soft delete).
- Instants are `timestamptz` (UTC). Local schedule values are `localDate date` + `*Minute int` (0–1439, or up to 2879 for times after midnight) interpreted in the user's timezone.
- Measurement-like rows carry `unit` and `source` (`manual | import | device:<name>`).

Reference data (exercise library, food DB, breathing practices) uses `userId NULL` for **app-provided** rows and a non-null `userId` for user-created ones, enforced by a check plus query scoping. App defaults are seeded by `prisma/seed/defaults/*`. **Personal values (the profile in the brief) are entered through onboarding, never seeded from source.** The brief's initial values become the onboarding form's pre-filled suggestions, held in a local, gitignored fixture file `prisma/seed/personal.local.json` (optional).

## ERD (core relationships)

```mermaid
erDiagram
  UserProfile ||--|| UserSettings : has
  UserProfile ||--o{ RoutineTemplate : owns
  RoutineTemplate ||--o{ RoutineItem : contains
  UserProfile ||--o{ DailyPlan : has
  DailyPlan ||--o{ PlannedActivity : contains
  RoutineItem |o--o{ PlannedActivity : "generated from"
  PlannedActivity ||--o{ ActivityEvent : "history"
  PlannedActivity |o--o| TrainingSession : "links"
  PlannedActivity |o--o| Meal : "links"

  UserProfile ||--o{ TrainingPlan : owns
  TrainingPlan ||--o{ TrainingPhase : has
  TrainingPhase ||--o{ TrainingWeek : has
  TrainingWeek ||--o{ SessionTemplate : schedules
  SessionTemplate ||--o{ SessionTemplateExercise : prescribes
  Exercise ||--o{ SessionTemplateExercise : ""
  SessionTemplate |o--o{ TrainingSession : "instantiated as"
  TrainingSession ||--o{ SessionExercise : has
  SessionExercise ||--o{ ExerciseSet : logs
  Exercise ||--o{ SessionExercise : ""
  TrainingSession |o--o{ RunInterval : "run segments"
  Exercise ||--o{ PersonalRecord : ""

  UserProfile ||--o{ Meal : logs
  Meal ||--o{ MealEntry : contains
  FoodItem ||--o{ MealEntry : "nutrition from"
  SavedRecipe ||--o{ RecipeIngredient : has
  FoodItem ||--o{ RecipeIngredient : ""
  SavedRecipe |o--o{ MealEntry : ""
  FoodItem ||--o{ FoodServing : "unit sizes"

  UserProfile ||--o{ WaterLog : ""
  UserProfile ||--o{ SleepLog : ""
  UserProfile ||--o{ DailyCheckIn : ""
  UserProfile ||--o{ PainLog : ""
  PainLog }o--o| TrainingSession : "triggered by"
  UserProfile ||--o{ HealthMetric : ""
  UserProfile ||--o{ BodyMeasurement : ""
  UserProfile ||--o{ ProgressPhoto : ""
  UserProfile ||--o{ StepLog : ""
  TrainingPlan ||--o{ AssessmentSchedule : ""
  UserProfile ||--o{ FitnessAssessment : ""
  FitnessAssessment ||--o{ AssessmentResult : ""

  UserProfile ||--o{ ReminderRule : ""
  UserProfile ||--o{ PushSubscription : ""
  UserProfile ||--o{ ApiToken : ""
  ApiToken ||--o{ ApiAccessLog : ""
  UserProfile ||--o{ AuditLog : ""
  UserProfile ||--o{ SyncMetadata : ""
  UserProfile ||--o{ SyncConflict : ""
  UserProfile ||--o{ DailySummary : ""
```

## Entities

### Identity & settings
**UserProfile**: `id` = Supabase `auth.users.id` (1:1), `displayName`, `birthDate` (age is derived, never stored), `heightCm`, `sex?`, `goals text[]`, `lifestyle jsonb` (desk hours, preferred workout time), `dietPattern` (enum: `eggetarian`…), `dietNotes`, `exerciseConsiderations text` (flat feet, shin history), `onboardedAt`.

**UserSettings**: `timezone` (IANA, default `Asia/Kolkata`), `unitPrefs jsonb` (`{ length: "in"|"cm", weight: "kg" }`), `weekStartsOn`, targets: `kcalTarget`, `proteinMinG`, `proteinMaxG`, `fatMinG`, `fatMaxG`, `fibreTargetG`, `waterTargetMl`, `stepsTarget`, `sleepTargetMinMin`/`sleepTargetMaxMin`, `wakeMinute`, `bedMinute`, `quietHoursStart/EndMinute`. Target changes write `AuditLog` entries so reports can use the target that applied on each date (also kept as `TargetHistory`: `effectiveFrom date`, snapshot jsonb).

### Routine & daily plan
**RoutineTemplate**: `name` ("Gym day", "Run day", "Yoga day", "Rest day", "Weekend"), `recurrence jsonb` (`{ type: "weekly", days: [1,3,5] }` or `{ type: "daily" }` or RRULE string), `priority int` (resolves when several match a date), `active`, `version`, `deletedAt`.

**RoutineItem**: `templateId`, `title`, `category` (enum: `wake, hydration, breathwork, mobility, gym, run, yoga, meal, work, walk, wind_down, sleep, check_in, custom`), `startMinute`, `durationMin` (or `endMinute`), `isFixed bool` (the shift engine won't move it), `isOptional`, `sortOrder`, `description`, `links jsonb` (`{ sessionTemplateId? , mealType? }`).

**DailyPlan**: `localDate`, `sourceTemplateId?`, `generatedAt`, `notes`. **Unique (userId, localDate).** Created on demand the first time a date is opened, or ahead of time by Plan. Editing a day never changes its template.

**PlannedActivity**:
- plan: `dailyPlanId`, `routineItemId?`, `title`, `category`, `plannedStartMinute`, `plannedEndMinute`, `isFixed`, `isOptional`, `sortOrder`, `description`
- actual: `status` (enum `upcoming | in_progress | paused | completed | skipped`), `actualStartAt timestamptz?`, `actualEndAt?`, `pausedMs int default 0`, `actualDurationMin` (derived on write: end − start − paused, can be overridden manually with `durationOverridden=true`)
- links: `trainingSessionId?`, `mealId?`
- `notes`, `version`, `deletedAt`
- `rescheduledCount int` (fast badge). The full history is in ActivityEvent.
- CHECKs: `plannedEndMinute > plannedStartMinute`; `actualEndAt >= actualStartAt`.
- Index: `(userId, dailyPlanId, plannedStartMinute)`.

"Rescheduled" is shown when `rescheduledCount > 0`. It's an **attribute, not a terminal status**, so a rescheduled activity can still be completed. The briefed status list maps to: Upcoming, In progress (+ Paused), Completed, Skipped, plus a Rescheduled badge.

**ActivityEvent** (append-only history): `activityId`, `type` (`started | paused | resumed | completed | skipped | rescheduled | reopened | time_corrected | note`), `at timestamptz`, `fromStartMinute?`, `toStartMinute?`, `fromEndMinute?`, `toEndMinute?`, `reason?` (`late_wake | overran | manual`), `batchId?` (groups one "shift day" operation so it can be undone), `payload jsonb`.

### Training
**TrainingPlan**: `name` ("16-week recomposition"), `startDate`, `weeks int`, `status` (`draft|active|completed|archived`), `notes`.
**TrainingPhase**: `planId`, `name` (Foundation, Build, Progress, Consolidate), `weekFrom`, `weekTo`, `focus`.
**TrainingWeek**: `phaseId`, `weekNumber`, `isDeload`, `notes`.
**SessionTemplate**: `weekId?` (null = reusable, e.g. "Full Body A"), `dayOfWeek?`, `name`, `kind` (`gym | run | mobility | breathwork | rest`), `targetDurationMin`, `runPrescription jsonb?` (for example `{ blocks: [{type:"run",sec:60},{type:"walk",sec:90}] , repeat: 8 }`).
**SessionTemplateExercise**: `sessionTemplateId`, `exerciseId`, `order`, `targetSets`, `targetRepsMin/Max`, `targetRpe?`, `restSec`, `progressionRule jsonb` (double progression: "when all sets hit the top of the rep range at RPE ≤8, add 2.5 kg"), `substitutes uuid[]`.

**Exercise** (library): `userId?`, `name`, `kind` (`strength | cardio | asana | mobility | stretch | breathwork`), `primaryMuscles text[]`, `secondaryMuscles text[]`, `equipment`, `loadType` (`weight | bodyweight | assisted | time | distance`), `instructions`, `cautions` (for example "avoid breath retention"), `mediaUrl?`, `isUnilateral`.

**TrainingSession** (what actually happened): `sessionTemplateId?`, `kind`, `localDate`, `startedAt`, `endedAt?`, `pausedMs`, `status` (`in_progress | completed | abandoned`), `rpe 1–10?`, `notes`, run fields: `runEnvironment` (`outdoor|treadmill`), `distanceM?`, `durationSec?`, `avgHr?`, `maxHr?`, `surface?`, `runType` (`easy|run_walk|tempo|long`), `discomfortNote?`. Pace and speed are **derived**, not stored.
**RunInterval**: `sessionId`, `order`, `type` (`run|walk|warmup|cooldown`), `plannedSec`, `actualSec`, `distanceM?`, `avgHr?`.
**SessionExercise**: `sessionId`, `exerciseId`, `order`, `substitutedFromExerciseId?`, `notes`.
**ExerciseSet**: `sessionExerciseId`, `setIndex`, `kind` (`warmup|working|drop|failure`), `reps?`, `weightKg?`, `durationSec?`, `distanceM?`, `rpe?`, `completedAt`, `notes`. CHECK: `reps >= 0`, `weightKg >= 0`.
**PersonalRecord** (materialised on set completion): `exerciseId`, `type` (`max_weight | est_1rm | max_reps_at_weight | max_volume_session | fastest_pace_distance`), `value`, `unit`, `achievedAt`, `setId`. Unique (userId, exerciseId, type, qualifier).

### Nutrition
**FoodItem**: `userId?` (null = app DB), `name`, `aliases text[]` (for example "dal", "toor dal"), `brand?`, `basis` (`per_100g | per_100ml | per_piece`), `kcal`, `proteinG`, `carbsG`, `fatG`, `fibreG`, `dataQuality` (`verified | label | estimate`), `source` (for example `IFCT-2017`, `USDA-FDC`, `user`), `isFavourite` (per user, via `FoodFavourite` join for app foods).
**FoodServing**: `foodId`, `label` ("1 katori", "1 roti", "1 cup"), `grams` (or ml). Lets users log in natural units.
**SavedRecipe**: `name`, `yieldServings`, `notes`; **RecipeIngredient**: `recipeId`, `foodId`, `quantity`, `unit`, `grams` (normalised). Recipe nutrition is computed, never typed in.
**SavedMeal** (a named bundle, "Usual breakfast") + **SavedMealItem** (`foodId|recipeId`, qty, unit).
**Meal**: `localDate`, `type` (`breakfast | lunch | snack | dinner | other`), `label?`, `loggedAt`, `plannedActivityId?`. Unique-ish (userId, localDate, type, label).
**MealEntry**: `mealId`, `foodId?`, `recipeId?`, `customName?`, `quantity`, `unit` (`g | ml | piece | cup | serving`), `servingId?`, `grams` (normalised), **snapshot macros** `kcal, proteinG, carbsG, fatG, fibreG` (copied at log time so later food-DB edits don't rewrite history), `isEstimate bool`.

### Hydration, sleep, recovery
**WaterLog**: `amountMl` (CHECK 1–3000), `loggedAt`, `localDate`, `source`. Append-only. Undo = soft delete.
**SleepLog**: `wakeDate` (unique per user), `bedtimeAt`, `sleepOnsetAt?`, `wakeAt`, `outOfBedAt?`, `awakenings int?`, `quality 1–5?`, `durationMin` (derived: onset or bedtime → wake), `source`, `notes`.
**DailyCheckIn**: `localDate` (unique per user), `energy`, `mood`, `stress`, `soreness`, `fatigue`, `motivation`, `recovery` (each 1–5, nullable so a skipped item is missing, not zero), `notes`, `checkedInAt`.
**PainLog**: `occurredAt`, `bodyArea` (enum: `neck, shoulder, upper_back, lower_back, elbow, wrist, hip, glute, hamstring, quad, knee, shin, calf, ankle, foot_arch, heel, other`), `side` (`left|right|both|na`), `intensity 0–10`, `type` (`sharp|dull|ache|burning|tightness|tingling|other`), `triggerActivity?` (`run|gym|yoga|sitting|walking|other`), `trainingSessionId?`, `durationMin?`, `affectsMovement bool`, `resolvedAt?`, `notes`.

### Body & metrics
**HealthMetric** (long/narrow, extensible): `type` (`weight | body_fat_pct | fat_mass | skeletal_muscle_mass | body_water | bmr | resting_hr | vo2max | bp_systolic | bp_diastolic | custom`), `customKey?`, `value numeric`, `unit`, `measuredAt`, `source` (`manual | smart_scale:<model> | device:<name> | import`), `deviceRef?`, `notes`, `externalId?` (for future wearable dedupe, unique per (userId, source, externalId)). Index (userId, type, measuredAt).
**BodyMeasurement**: same shape with `site` (`waist_navel | waist_narrowest | chest | hips | thigh | arm | neck | custom`), `side?`, `valueCm` (canonical), `enteredValue`, `enteredUnit`.
**ProgressPhoto**: `storagePath` (`photos/{userId}/{uuid}.jpg` in a private bucket), `takenAt`, `pose` (`front|side|back|other`), `notes`, `widthPx/heightPx`. Served only through server-generated signed URLs (60s). EXIF is stripped on upload.
**StepLog**: `localDate`, `steps`, `activeMinutes?`, `walkingMinutes?`, `source`, unique (userId, localDate, source). The display shows the preferred source.

### Assessments
**AssessmentSchedule**: `planId`, `weekNumber` (0, 4, 8, 12, 16), `dueDate`.
**FitnessAssessment**: `scheduleId?`, `performedAt`, `conditions jsonb` (time of day, fasted, surface, footwear, notes).
**AssessmentResult**: `assessmentId`, `test` (`six_min_walk_m | sit_to_stand_30s | incline_pushups | plank_sec | …`), `value`, `unit`, `notes`. Measurements and composition taken during an assessment are written as normal HealthMetric/BodyMeasurement rows linked by `assessmentId`.

### Notifications
**ReminderRule**: `kind` (`wake|workout|meal|water|walk|mobility|eye_rest|sleep|check_in|assessment|movement`), `enabled`, `schedule jsonb` (fixed minute, interval within a window, or relative to an activity), `quietHoursRespect`, `snoozedUntil?`.
**PushSubscription**: `endpoint` (unique), `p256dh`, `auth`, `userAgent`, `lastSuccessAt`, `failedCount`.

### API, audit, sync, aggregates
**ApiToken**: `name`, `prefix` (first 8 chars, shown in the UI), `tokenHash` (SHA-256, unique), `scopes text[]`, `expiresAt?`, `lastUsedAt?`, `revokedAt?`, `rotatedFromId?`.
**ApiAccessLog**: `tokenId`, `route`, `status`, `ipHash`, `at`. Retained for 90 days.
**RateLimitWindow**: `key`, `windowStart`, `count`. PK (key, windowStart).
**AuditLog**: `entity`, `entityId`, `action` (`create|update|delete|restore|conflict_resolved|token_*`), `before jsonb`, `after jsonb`, `actor` (`user|sync|system|api`), `at`.
**SyncMetadata**: `opId` (PK), `deviceId`, `entity`, `entityId`, `appliedAt`, `resultVersion`, `resultStatus`. Gives idempotent replays.
**SyncConflict**: `entity`, `entityId`, `clientPayload jsonb`, `serverSnapshot jsonb`, `detectedAt`, `resolvedAt?`, `resolution` (`kept_server|kept_client|merged`).
**DailySummary** (derived cache, rebuildable): `localDate`, `plannedCount`, `completedCount`, `kcal`, `proteinG`, `waterMl`, `sleepMin?`, `steps?`, `trainingMin`, `checkInAvg?`, `weightKg7dAvg?`. Recomputed by services on writes for that date. Powers Insights, reports and the API. Null means missing data.

## Retention & deletion
- Account deletion: cascade on all user rows, plus removal of storage objects (a background job), with a confirmation dialog and an export offered first.
- Soft-deleted rows are purged after 30 days, except AuditLog (kept for the account's lifetime) and ApiAccessLog (90 days).
- Backups: Supabase daily backups (PITR if the plan allows), plus a documented `pg_dump` script and the user-facing JSON export as a third copy.
