# 02 — Information Architecture & Navigation

## Primary navigation

| # | Tab | Route | Job |
|---|---|---|---|
| 1 | **Today** | `/today` | Now, next, what's done, quick logs. The command centre. |
| 2 | **Plan** | `/plan` | Week calendar, routine templates, a day's overrides, schedule shift |
| 3 | **Train** | `/train` | Today's session, programme, history, library, assessments |
| 4 | **Nutrition** | `/nutrition` | Meals, water, targets, foods/recipes |
| 5 | **Insights** | `/insights` | Analytics, trends, weekly/monthly reports |

Secondary area: **Me** (avatar in the top bar on mobile, bottom of the sidebar on desktop) at `/me`.

- Mobile (<768px): a 5-item bottom tab bar (icon + label, 56px plus the safe-area inset), and a top bar with the date, sync status and avatar. A global **Log** sheet opens from Today's quick-log row and from a `+` in the top bar.
- Tablet (768–1023px): a collapsed icon rail (Hairline `sidebar`, rail mode) and a single column.
- Desktop (≥1024px): the full Hairline `sidebar` (Today/Plan/Train/Nutrition/Insights, then a "Health" group with Sleep & Recovery, Body, Assessments, then Me) and a page header. Content up to 1200px wide, two columns where it helps.

## Route map

```
/login  /onboarding (steps: profile → body → routine & sleep → nutrition & water → training → reminders)

/today
  /today/activity/[id]          activity detail (also a sheet on mobile)
  /today/check-in               daily check-in (sheet)
/plan
  /plan?week=2026-W49           week calendar
  /plan/day/[date]              one day's plan (overrides)
  /plan/routines                templates list
  /plan/routines/[id]           template editor (items, recurrence)
/train
  /train/session/[id]           active gym workout
  /train/run/[id]               active run / interval session
  /train/mobility/[id]          yoga / pranayama session
  /train/programme              16-week plan, phases, weeks
  /train/history                past sessions, PRs
  /train/library                exercises, asanas, breathing practices
  /train/assessments            baseline + week 4/8/12/16
/nutrition
  /nutrition?date=              day view: meals, macros, water
  /nutrition/log/[meal]         food search & add (sheet on mobile)
  /nutrition/foods              foods, recipes, saved meals
  /nutrition/water              water history
/insights
  /insights?range=7d|30d|90d|custom
  /insights/[metric]            single metric deep dive
  /insights/reports             weekly / monthly reports
/me
  /me/sleep  /me/recovery (check-ins + pain log)
  /me/body   (metrics, measurements, photos)
  /me/profile  /me/targets  /me/notifications  /me/export  /me/api  /me/sync
```

## Main user journeys

### J1 — Morning (05:00–07:30), the most important flow
1. Open the app → Today shows "Good morning. Wake up · 05:00 planned". Tap **Start day** → the wake activity is completed with the actual time. If it's later than planned by more than 15 minutes, an inline prompt appears: "You're 25 min behind. Shift remaining morning?" → preview of the shift → Confirm.
2. Hydration: one tap on `+250 ml` in the quick row.
3. Pranayama → **Start**. The activity row becomes "In progress" with a timer, and the guided practice opens if one is attached. **Complete**.
4. Gym (Mon) → **Start workout** opens `/train/session/[id]`, pre-filled from the programme with last time's numbers beside each exercise. Log sets inline, the rest timer starts on its own, then **Finish** → session RPE and notes. The activity is marked complete with the actual duration.
5. Back on Today, the completion % has gone up and the next activity is Breakfast 09:30.

### J2 — Log a meal (target ≤3 taps for a repeat meal)
Today → "Breakfast" row → **Log** → sheet with Recent / Favourites / Saved meals at the top → tap "Usual breakfast" → Add. For a new food: search (works offline against cached foods) → pick → quantity stepper/unit → Add. Macros come from the food database, and estimates are flagged with "≈".

### J3 — Running late, re-plan
Today banner: "Gym ran 20 min over." → **Adjust day** → the shift preview shows the moved items in a diff (old → new time), with fixed items (Work start, meetings) locked. Activities that no longer fit are flagged "Doesn't fit: skip or shorten?" and are never deleted silently. Confirm → the changes are written as `ActivityEvent: rescheduled`.

### J4 — Evening wind-down
21:30 check-in (6 quick scales plus optional pain, in under 60 seconds) → sleep log the next morning (bedtime, wake, quality) prefilled from planned times.

### J5 — Weekly review (Sunday)
Insights → Reports → This week: planned vs done, training volume, protein average, sleep average, weight 7-day trend, pain overview, "what improved / needs attention" (rule-based, factual).

### J6 — Offline at the gym
Airplane mode → workout logging works fully. The top bar shows "Offline · 14 changes pending". Reconnect → "Synced 08:02".

## Responsive screen plan

| Screen | Mobile | Desktop |
|---|---|---|
| Today | One column: Now card → quick-log row → timeline → today's numbers | Left: Now + timeline. Right: rings, macros, water, sleep/steps/recovery |
| Plan | Day view by default, swipe days; week calendar (1–3 days wide) | 7-day week calendar plus template list |
| Active workout | Full screen, one exercise in focus, sticky rest timer | Exercise list on the left, focused exercise on the right |
| Nutrition | Macros → water → meals list; logging as a bottom sheet | Two columns: meals / macros + water |
| Insights | Range control, then stacked charts, one per metric | Grid of 2 charts per row with a sticky range bar |
| Settings | List → detail pages | Two-pane (list + detail) |
