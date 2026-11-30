# PULSE API and data export

Two ways to get your data out: a **download** (JSON or CSV) from the app, and a **read-only API** with personal access tokens.
Both only ever return the signed-in user's or token owner's own rows.

## Data export

Me > Data export, or `GET /api/export` while signed in (session cookie; `401` JSON otherwise).

| Query | Meaning |
| --- | --- |
| `modules` | Comma separated, or `all`. One of `plan, routines, training, nutrition, water, sleep, checkins, pain, metrics, measurements, steps, photos, assessments, settings, summaries`. |
| `from`, `to` | Local dates (`YYYY-MM-DD`), both or neither. At most 3 years. Leave out for everything. |
| `format` | `json` (default) or `csv`. |
| `table` | CSV only. Which table of the module; needed when the module has several (for example `training` has `exercise_sets`, `training_sessions`, ...). |

**JSON** is one document:

```json
{
  "exportedAt": "2026-11-30T10:00:00.000Z",
  "app": "PULSE",
  "schemaVersion": 1,
  "timezone": "Asia/Kolkata",
  "range": { "from": null, "to": null },
  "modules": ["water"],
  "units": { "weight": "kg", "length": "cm", "timestamps": "ISO 8601 UTC", "...": "..." },
  "notes": ["..."],
  "data": { "water": { "water_logs": [ { "id": "...", "amount_ml": 500, "logged_at": "2026-11-10T06:30:00.000Z", "local_date": "2026-11-10" } ] } }
}
```

**CSV** is one file per table: UTF-8 with a byte order mark (Excel opens it correctly), a header row, RFC 4180 quoting, CRLF line ends.
Empty cells are missing values, never 0. JSON and array columns are written as JSON text.

- Ids and foreign ids (`*_id`) are kept as stored, so relationships can be rebuilt.
- Timestamps are ISO 8601 UTC. Dates are `YYYY-MM-DD`. Tables with an instant also get a `local_date` column in `timezone`.
- Units are canonical: kg, cm, ml, g, kcal, m, seconds (the column name says which).
- The range narrows logs and history. Definitions (routines, programmes, recipes, custom foods, settings) are always exported in full.
- Soft-deleted rows are not exported. Photos: details only; image files are downloaded from the Body page.
- Every download writes an `export` entry to your audit log.

```bash
# in the browser console or with your session cookie
curl -b cookies.txt -OJ "https://YOUR-HOST/api/export?modules=training&from=2026-11-01&to=2026-11-30&format=csv&table=exercise_sets"
```

## API v1 (read-only)

Base path `/api/v1`. Description: `GET /api/v1/openapi.json` (OpenAPI 3.1, public, contains no data).

### Tokens

Create them in Me > API access. A token looks like `pulse_pat_` + 43 characters, is shown **once**, and only its SHA-256 is stored.
Pick the scopes it needs and an expiry. You can **rotate** (new token, same scopes and expiry, the old one stops at once) or **revoke** it.
Up to 10 active tokens. Token create, revoke and rotate are written to your audit log.

| Scope | Routes |
| --- | --- |
| `read:summary` | `/health/summary` |
| `read:daily` | `/health/daily` |
| `read:training` | `/health/training` |
| `read:nutrition` | `/health/nutrition` |
| `read:measurements` | `/health/measurements` |
| `read:reports` | `/health/weekly-report` |

Send `Authorization: Bearer pulse_pat_...`. Keep tokens out of URLs, shared code and screenshots.

### Routes

All are `GET`. Dates are local `YYYY-MM-DD` in the account timezone; ranges are inclusive and at most **400 days**.

| Route | Query | Returns |
| --- | --- | --- |
| `/api/v1/health/summary` | `from`, `to` | One row per day (`computed: false` and all values null for days never computed), plus averages, totals, activity completion and weight change over the range. |
| `/api/v1/health/daily` | `date` | One day in full: summary, planned and actual activities, meals and totals, water, sleep, check-in, steps, training sessions with sets, pain entries. |
| `/api/v1/health/training` | `from`, `to` | Sessions with exercises, sets and run intervals, and personal records achieved in the range. |
| `/api/v1/health/nutrition` | `from`, `to` | Daily totals and every meal with its entries. |
| `/api/v1/health/measurements` | `from`, `to` (both or neither; default last 90 days) | Latest body metrics and tape measurements, and their series over the window. |
| `/api/v1/health/weekly-report` | `week` (a date in that week, or `2026-W48`) | The weekly report. `404` for a week that has not started. |

Every response carries `timezone`, `units` and `generatedAt`. Timestamps are ISO 8601 UTC, each with a matching `localDate` where it matters.
Missing values are `null`, never `0`. Responses are `Cache-Control: no-store`.

```bash
export PULSE_TOKEN=pulse_pat_...

curl -s -H "Authorization: Bearer $PULSE_TOKEN" \
  "https://YOUR-HOST/api/v1/health/summary?from=2026-11-01&to=2026-11-30"

curl -s -H "Authorization: Bearer $PULSE_TOKEN" \
  "https://YOUR-HOST/api/v1/health/daily?date=2026-11-30"

curl -s -H "Authorization: Bearer $PULSE_TOKEN" \
  "https://YOUR-HOST/api/v1/health/training?from=2026-11-01&to=2026-11-30"

curl -s -H "Authorization: Bearer $PULSE_TOKEN" \
  "https://YOUR-HOST/api/v1/health/nutrition?from=2026-11-24&to=2026-11-30"

curl -s -H "Authorization: Bearer $PULSE_TOKEN" \
  "https://YOUR-HOST/api/v1/health/measurements"

curl -s -H "Authorization: Bearer $PULSE_TOKEN" \
  "https://YOUR-HOST/api/v1/health/weekly-report?week=2026-W48"
```

### Errors

Always JSON: `{ "error": { "code": "...", "message": "..." } }`.

| Status | `code` | When |
| --- | --- | --- |
| 400 | `invalid_request` | A query parameter is missing or invalid (bad date, range over 400 days). |
| 401 | `invalid_token` | Missing, malformed, unknown, revoked or expired token. These are deliberately not told apart. |
| 403 | `insufficient_scope` | The token lacks the route's scope. |
| 404 | `not_found` | Nothing to report (for example a future week). |
| 429 | `rate_limited` | Over the limit. Wait `Retry-After` seconds. |
| 500 | `internal_error` | Something went wrong on our side. |

### Rate limits

60 requests per minute and 1000 per day, per token, in fixed windows (a Postgres counter). Every response has
`X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (Unix seconds); a `429` also has `Retry-After`.

### Access log and privacy

Each call from a known token is recorded (token, route, status, time, and a keyed hash of the caller's IP; never the address itself) and
kept for 90 days. The API never serves data without a valid token; nothing is public except the OpenAPI description.
