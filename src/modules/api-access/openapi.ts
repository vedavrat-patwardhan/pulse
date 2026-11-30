import { API_MAX_RANGE_DAYS } from "./schemas";

type Json = Record<string, unknown>;

const date = (description: string) => ({ type: "string", format: "date", description });
const nullableNumber = { type: ["number", "null"] };

const queryParam = (name: string, description: string, required = true): Json => ({
  name,
  in: "query",
  required,
  description,
  schema: { type: "string", format: "date" },
});

const rangeParams = [
  queryParam("from", "First local date, YYYY-MM-DD."),
  queryParam("to", `Last local date, inclusive. At most ${API_MAX_RANGE_DAYS} days after \`from\`.`),
];

const errorResponses = (scope: string): Json => ({
  "400": { $ref: "#/components/responses/InvalidRequest" },
  "401": { $ref: "#/components/responses/InvalidToken" },
  "403": { description: `The token does not have the ${scope} scope.`, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
  "429": { $ref: "#/components/responses/RateLimited" },
});

function operation(summary: string, description: string, scope: string, parameters: Json[], ok: string, extra: Json = {}): Json {
  return {
    get: {
      summary,
      description,
      operationId: summary.replace(/\W+(\w)/g, (_, c: string) => c.toUpperCase()).replace(/^\w/, (c) => c.toLowerCase()),
      tags: ["Health"],
      security: [{ bearerAuth: [scope] }],
      parameters,
      responses: {
        "200": {
          description: "OK",
          headers: { "X-RateLimit-Limit": { $ref: "#/components/headers/RateLimitLimit" }, "X-RateLimit-Remaining": { $ref: "#/components/headers/RateLimitRemaining" }, "X-RateLimit-Reset": { $ref: "#/components/headers/RateLimitReset" } },
          content: { "application/json": { schema: { $ref: `#/components/schemas/${ok}` } } },
        },
        ...errorResponses(scope),
        ...extra,
      },
    },
  };
}

const NOT_FOUND = { "404": { description: "Nothing to report for that period (for example a week that has not started).", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } };

const frame: Json = {
  timezone: { type: "string", description: "IANA timezone of the account. Local dates are in this zone." },
  units: { type: "object", additionalProperties: { type: "string" } },
  generatedAt: { type: "string", format: "date-time" },
};

const withFrame = (properties: Json): Json => ({
  type: "object",
  required: ["timezone", "units", "generatedAt"],
  properties: { ...frame, ...properties },
});

const range: Json = {
  type: "object",
  properties: { from: date("First local date"), to: date("Last local date"), days: { type: "integer" } },
};

const summaryDay: Json = {
  type: "object",
  description: "One local day. `computed: false` means the day was never computed and every value is null (not zero).",
  properties: {
    date: date("Local date"),
    computed: { type: "boolean" },
    ...Object.fromEntries(
      ["plannedCount", "completedCount", "skippedCount", "kcal", "proteinG", "carbsG", "fatG", "fibreG", "waterMl", "sleepMin", "steps", "trainingMin", "trainingVolumeKg", "runDistanceM", "runDurationSec", "checkInAvg", "weightKg", "painMax"].map((k) => [k, nullableNumber]),
    ),
    computedAt: { type: ["string", "null"], format: "date-time" },
  },
};

const free = (description: string): Json => ({ type: "object", additionalProperties: true, description });

/** The OpenAPI 3.1 description of /api/v1. Contains no user data. */
export function buildOpenApi(serverUrl: string): Json {
  return {
    openapi: "3.1.0",
    info: {
      title: "PULSE read-only API",
      version: "1.0.0",
      description:
        "Read your own PULSE data with a personal access token. Create tokens in the app under Me > API access. " +
        "Every response is JSON with `Cache-Control: no-store`. Timestamps are ISO 8601 UTC; local dates are YYYY-MM-DD in the account timezone. " +
        "Missing values are `null`, never 0. Limits: 60 requests per minute and 1000 per day per token.",
    },
    servers: [{ url: serverUrl }],
    tags: [{ name: "Health" }],
    paths: {
      "/api/v1/health/summary": operation("Get summary", "Per-day aggregates over a range, plus averages and totals across it.", "read:summary", rangeParams, "SummaryResponse"),
      "/api/v1/health/daily": operation("Get daily", "One day in full: summary, activities (planned and actual), meals and water, sleep, check-in, steps, training sessions and pain entries.", "read:daily", [queryParam("date", "Local date, YYYY-MM-DD.")], "DailyResponse"),
      "/api/v1/health/training": operation("Get training", "Training sessions with exercises, sets and run intervals, and personal records achieved in the range.", "read:training", rangeParams, "TrainingResponse"),
      "/api/v1/health/nutrition": operation("Get nutrition", "Daily nutrition totals and every meal with its entries.", "read:nutrition", rangeParams, "NutritionResponse"),
      "/api/v1/health/measurements": operation(
        "Get measurements",
        "Latest body metrics and measurements, and their series over the window (the last 90 days unless `from` and `to` are given).",
        "read:measurements",
        [queryParam("from", "First local date. Give both `from` and `to`, or neither.", false), queryParam("to", "Last local date.", false)],
        "MeasurementsResponse",
      ),
      "/api/v1/health/weekly-report": operation(
        "Get weekly report",
        "The weekly report for the week that contains a date, or for an ISO week.",
        "read:reports",
        [{ name: "week", in: "query", required: true, description: "A local date (YYYY-MM-DD, any day of the week) or an ISO week such as 2026-W48.", schema: { type: "string" } }],
        "WeeklyReportResponse",
        NOT_FOUND,
      ),
    },
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", description: "A personal access token: `Authorization: Bearer pulse_pat_...`. Each route needs one scope." },
      },
      headers: {
        RateLimitLimit: { description: "Requests allowed in the current window.", schema: { type: "integer" } },
        RateLimitRemaining: { description: "Requests left in the current window.", schema: { type: "integer" } },
        RateLimitReset: { description: "When the window resets, in Unix seconds.", schema: { type: "integer" } },
      },
      responses: {
        InvalidRequest: { description: "A query parameter is missing or invalid.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        InvalidToken: { description: "The token is missing, malformed, unknown, revoked or expired. These are not told apart.", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        RateLimited: { description: "Over the rate limit. Wait `Retry-After` seconds.", headers: { "Retry-After": { schema: { type: "integer" } } }, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { enum: ["invalid_token", "insufficient_scope", "invalid_request", "not_found", "rate_limited", "internal_error"] },
                message: { type: "string" },
              },
            },
          },
        },
        SummaryDay: summaryDay,
        SummaryResponse: withFrame({
          range,
          aggregates: free("Averages, totals, activity completion and weight change over the range."),
          days: { type: "array", items: { $ref: "#/components/schemas/SummaryDay" } },
        }),
        DailyResponse: withFrame({
          date: date("Local date"),
          summary: { oneOf: [{ $ref: "#/components/schemas/SummaryDay" }, { type: "null" }] },
          activities: free("Planned and actual activities, or null when the day has no plan."),
          nutrition: free("Totals, targets and meals."),
          water: free("Total, target and logs."),
          sleep: free("The night that ended on this date, or null."),
          checkIn: free("The day's check-in, or null."),
          steps: free("Steps for the day."),
          training: { type: "array", items: free("A training session with exercises, sets and intervals.") },
          pain: { type: "array", items: free("A pain log entry.") },
        }),
        TrainingResponse: withFrame({
          range,
          sessions: { type: "array", items: free("A training session with exercises, sets and intervals.") },
          personalRecords: { type: "array", items: free("A personal record achieved in the range.") },
        }),
        NutritionResponse: withFrame({
          range,
          days: { type: "array", items: free("Daily totals: kcal, proteinG, carbsG, fatG, fibreG, waterMl.") },
          meals: { type: "array", items: free("A meal with its entries and totals.") },
        }),
        MeasurementsResponse: withFrame({
          range,
          latest: free("Latest value per metric type and per measurement site."),
          series: free("Series per metric type and per measurement site over the window."),
        }),
        WeeklyReportResponse: withFrame({
          week: { type: "object", properties: { start: date("Monday"), end: date("Sunday") } },
          report: free("The weekly report: stats, comparison with the previous week and plain-language statements."),
        }),
      },
    },
  };
}
