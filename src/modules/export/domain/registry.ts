// What a user can export. Pure data: which Prisma model backs each table, how a date range
// narrows it, and where its `local_date` column comes from. The columns themselves come from
// the generated client at run time (infrastructure/columns.ts), so a new column is exported
// without touching this file.

export const EXPORT_MODULES = [
  "plan",
  "routines",
  "training",
  "nutrition",
  "water",
  "sleep",
  "checkins",
  "pain",
  "metrics",
  "measurements",
  "steps",
  "photos",
  "assessments",
  "settings",
  "summaries",
  "tempo",
] as const;
export type ExportModule = (typeof EXPORT_MODULES)[number];

export const MODULE_LABELS: Record<ExportModule, { label: string; description: string }> = {
  plan: { label: "Daily plans", description: "Daily plans, planned and actual activities, their event history and your vacations." },
  routines: { label: "Routines", description: "Routine templates and their items." },
  training: {
    label: "Training",
    description: "Programmes, session templates, sessions, exercises, sets, run intervals, personal records and your custom exercises.",
  },
  nutrition: { label: "Nutrition", description: "Meals and entries, your custom foods, recipes and saved meals." },
  water: { label: "Water", description: "Every water log." },
  sleep: { label: "Sleep", description: "Sleep logs." },
  checkins: { label: "Check-ins", description: "Daily energy, mood, stress and recovery check-ins." },
  pain: { label: "Pain", description: "Pain log entries." },
  metrics: { label: "Body metrics", description: "Weight, body fat, resting heart rate and other metrics." },
  measurements: { label: "Measurements", description: "Tape measurements (waist, chest, thighs and so on)." },
  steps: { label: "Steps", description: "Daily step counts." },
  photos: {
    label: "Progress photos",
    description: "Photo details only (date, pose, notes). The image files are downloaded separately from the Body page.",
  },
  assessments: { label: "Assessments", description: "Fitness assessments, their results and schedule." },
  settings: { label: "Settings and targets", description: "Your profile, settings, and the history of your targets." },
  summaries: { label: "Daily summaries", description: "The derived per-day totals that power Insights and reports." },
  tempo: {
    label: "Tempo chats",
    description: "Your recent conversations with Tempo (the text you saw, with times) and the changes Tempo made for you. Chats are kept for 7 days.",
  },
};

/** How a date range narrows a table. */
export type RangeSpec =
  | { kind: "none" }
  /** A `@db.Date` column (local date). */
  | { kind: "date"; field: string }
  /** A timestamptz column; the range is the user's local days. */
  | { kind: "instant"; field: string }
  /** Through a required to-one relation to a parent that has its own spec. */
  | { kind: "via"; relation: string; parent: RangeSpec };

/** Where the `local_date` column of a row comes from. */
export type LocalDateSpec =
  /** Already a date column on the row (written as `local_date` as well when it has another name). */
  | { kind: "column"; field: string }
  /** The local date, in the user's timezone, of an instant column. */
  | { kind: "instant"; field: string };

export type ExportTable = {
  /** snake_case table name; also the CSV file name and the key in the JSON document. */
  name: string;
  module: ExportModule;
  /** Prisma model name. */
  model: string;
  range: RangeSpec;
  localDate: LocalDateSpec | null;
  /** Stable order for paging. Defaults to `id`. */
  orderBy?: Record<string, "asc">[];
  /** The column that holds the owner. `id` for the profile row itself. Defaults to `userId`. */
  userKey?: "userId" | "id";
  /** Stored columns left out of the export (on top of the owner and soft-delete marker). */
  omit?: readonly string[];
};

const date = (field: string): RangeSpec => ({ kind: "date", field });
const instant = (field: string): RangeSpec => ({ kind: "instant", field });
const via = (relation: string, parent: RangeSpec): RangeSpec => ({ kind: "via", relation, parent });
const none: RangeSpec = { kind: "none" };
const col = (field: string): LocalDateSpec => ({ kind: "column", field });
const at = (field: string): LocalDateSpec => ({ kind: "instant", field });

const session = via("session", date("localDate"));

export const EXPORT_TABLES: readonly ExportTable[] = [
  // plan
  { name: "daily_plans", module: "plan", model: "DailyPlan", range: date("localDate"), localDate: col("localDate") },
  { name: "planned_activities", module: "plan", model: "PlannedActivity", range: via("dailyPlan", date("localDate")), localDate: null },
  { name: "activity_events", module: "plan", model: "ActivityEvent", range: instant("at"), localDate: at("at") },
  { name: "vacations", module: "plan", model: "Vacation", range: date("startDate"), localDate: col("startDate"), orderBy: [{ startDate: "asc" }] },
  // routines
  { name: "routine_templates", module: "routines", model: "RoutineTemplate", range: none, localDate: null },
  { name: "routine_items", module: "routines", model: "RoutineItem", range: none, localDate: null },
  // training
  { name: "gym_documents", module: "training", model: "GymDocument", range: none, localDate: null, orderBy: [{ userId: "asc" }] },
  { name: "training_plans", module: "training", model: "TrainingPlan", range: none, localDate: null },
  { name: "training_phases", module: "training", model: "TrainingPhase", range: none, localDate: null },
  { name: "training_weeks", module: "training", model: "TrainingWeek", range: none, localDate: null },
  { name: "training_week_sessions", module: "training", model: "TrainingWeekSession", range: none, localDate: null },
  { name: "session_templates", module: "training", model: "SessionTemplate", range: none, localDate: null },
  { name: "session_template_exercises", module: "training", model: "SessionTemplateExercise", range: none, localDate: null },
  { name: "custom_exercises", module: "training", model: "Exercise", range: none, localDate: null },
  { name: "training_sessions", module: "training", model: "TrainingSession", range: date("localDate"), localDate: col("localDate") },
  { name: "session_exercises", module: "training", model: "SessionExercise", range: session, localDate: null },
  {
    name: "exercise_sets",
    module: "training",
    model: "ExerciseSet",
    range: via("sessionExercise", session),
    localDate: at("completedAt"),
  },
  { name: "run_intervals", module: "training", model: "RunInterval", range: session, localDate: null },
  { name: "personal_records", module: "training", model: "PersonalRecord", range: instant("achievedAt"), localDate: at("achievedAt") },
  // nutrition
  { name: "meals", module: "nutrition", model: "Meal", range: date("localDate"), localDate: col("localDate") },
  { name: "meal_entries", module: "nutrition", model: "MealEntry", range: via("meal", date("localDate")), localDate: at("loggedAt") },
  { name: "custom_foods", module: "nutrition", model: "FoodItem", range: none, localDate: null },
  { name: "food_servings", module: "nutrition", model: "FoodServing", range: none, localDate: null },
  { name: "food_favourites", module: "nutrition", model: "FoodFavourite", range: none, localDate: null, orderBy: [{ foodId: "asc" }] },
  { name: "recipes", module: "nutrition", model: "SavedRecipe", range: none, localDate: null },
  { name: "recipe_ingredients", module: "nutrition", model: "RecipeIngredient", range: none, localDate: null },
  { name: "saved_meals", module: "nutrition", model: "SavedMeal", range: none, localDate: null },
  { name: "saved_meal_items", module: "nutrition", model: "SavedMealItem", range: none, localDate: null },
  // single-table modules
  { name: "water_logs", module: "water", model: "WaterLog", range: date("localDate"), localDate: col("localDate") },
  { name: "sleep_logs", module: "sleep", model: "SleepLog", range: date("wakeDate"), localDate: col("wakeDate") },
  { name: "daily_check_ins", module: "checkins", model: "DailyCheckIn", range: date("localDate"), localDate: col("localDate") },
  { name: "pain_logs", module: "pain", model: "PainLog", range: date("localDate"), localDate: col("localDate") },
  { name: "health_metrics", module: "metrics", model: "HealthMetric", range: instant("measuredAt"), localDate: at("measuredAt") },
  { name: "body_measurements", module: "measurements", model: "BodyMeasurement", range: instant("measuredAt"), localDate: at("measuredAt") },
  { name: "step_logs", module: "steps", model: "StepLog", range: date("localDate"), localDate: col("localDate") },
  { name: "progress_photos", module: "photos", model: "ProgressPhoto", range: date("localDate"), localDate: col("localDate") },
  // assessments
  { name: "assessment_schedules", module: "assessments", model: "AssessmentSchedule", range: none, localDate: null },
  { name: "fitness_assessments", module: "assessments", model: "FitnessAssessment", range: date("localDate"), localDate: col("localDate") },
  {
    name: "assessment_results",
    module: "assessments",
    model: "AssessmentResult",
    range: via("assessment", date("localDate")),
    localDate: null,
  },
  // settings
  { name: "profile", module: "settings", model: "UserProfile", range: none, localDate: null, userKey: "id" },
  { name: "user_settings", module: "settings", model: "UserSettings", range: none, localDate: null },
  { name: "target_history", module: "settings", model: "TargetHistory", range: none, localDate: null },
  // summaries
  {
    name: "daily_summaries",
    module: "summaries",
    model: "DailySummary",
    range: date("localDate"),
    localDate: col("localDate"),
    orderBy: [{ localDate: "asc" }],
  },
  // tempo: what the user saw, not the raw API content blocks (`content`), undo payloads or file ids
  { name: "tempo_conversations", module: "tempo", model: "AssistantConversation", range: instant("lastMessageAt"), localDate: at("lastMessageAt") },
  {
    name: "tempo_messages",
    module: "tempo",
    model: "AssistantMessage",
    range: instant("createdAt"),
    localDate: at("createdAt"),
    omit: ["content", "inputTokens", "outputTokens"],
  },
  { name: "tempo_actions", module: "tempo", model: "AssistantAction", range: instant("createdAt"), localDate: at("createdAt"), omit: ["undo"] },
];

export function tablesOf(module: ExportModule): ExportTable[] {
  return EXPORT_TABLES.filter((t) => t.module === module);
}

export function findTable(name: string): ExportTable | undefined {
  return EXPORT_TABLES.find((t) => t.name === name);
}

/** The canonical units used in every exported column. Column names carry the unit (weight_kg, value_cm...). */
export const EXPORT_UNITS = {
  weight: "kg",
  length: "cm",
  distance: "m",
  volume: "ml",
  energy: "kcal",
  macros: "g",
  duration: "sec (columns ending _sec), min (columns ending _min)",
  steps: "count",
  clock_minutes: "minutes since local midnight (columns ending _minute)",
  timestamps: "ISO 8601 UTC",
  local_date: "YYYY-MM-DD in the timezone given in the export",
} as const;

/** Tables that hold user rows but are deliberately not exported (operational, not the user's records). */
export const EXCLUDED_MODELS = [
  "SyncMetadata",
  "SyncConflict",
  "AuditLog",
  "ReminderRule",
  "PushSubscription",
  "ApiToken",
  "ApiAccessLog",
  // Meal photos sent to Tempo: transient copies on Anthropic's side, purged with the conversation.
  "AssistantFile",
] as const;
