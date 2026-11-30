# 04 — UI/UX Blueprint

## Design system

**Character:** an editorial, Swiss-leaning layout. Hierarchy comes from type, hairline rules and whitespace, not from boxes. Cards only where a surface is interactive (a vessel to tap, a timer). Lists are separated by 1px rules.

### Tokens (light only, mapped onto shadcn variables so Hairline components inherit them)

| Token | Value | shadcn var |
|---|---|---|
| Background (ivory) | `#F7F5EF` | `--background` |
| Surface | `#FFFFFF` | `--card`, `--popover` |
| Ink (charcoal) | `#1F2321` | `--foreground` |
| Muted ink | `#6B706B` | `--muted-foreground` |
| Subtle fill | `#EFECE4` | `--muted`, `--secondary` |
| Hairline border | `#E2DED4` | `--border`, `--input` |
| Forest (brand/action) | `#2F5D46` | `--primary` (fg `#FFFFFF`) |
| Forest tint | `#E3ECE6` | `--accent` |
| Focus ring | `#2F5D46` at 40% | `--ring` |
| Success | `#3E7B57` | `--success` (custom) |
| Warning (amber, muted) | `#B7791F` | `--warning` (custom) |
| Error (brick) | `#B4442F` | `--destructive` |
| Chart 1–5 | forest `#2F5D46`, sage `#8BA888`, ochre `#C49A45`, slate-blue `#5B7A99`, clay `#B9775A` | `--chart-1..5` |

Required: set `--chart-*` (the shadcn defaults are greys, which Hairline charts would then render). **No `.dark` block and no theme toggle.** Hairline components that ship dark-only aesthetics (pillar-chart, stage-timeline, track-player) are excluded.

Contrast: muted ink on ivory is about 4.9:1 and forest on ivory about 7.4:1 (both pass AA for body text). Status is never shown by colour alone; it always has a word or icon too.

- **Type:** "Inter Tight" (UI) + "Newsreader" (display numerals and section titles, editorial feel), via `next/font`. Scale: 12 / 14 / 16 / 20 / 28 / 40. Tabular numerals for every metric.
- **Spacing:** 4px base (4, 8, 12, 16, 24, 32, 48). 16px mobile gutter.
- **Radii:** 6px controls, 10px sheets/vessels. Mostly square layout.
- **Elevation:** none by default. 1px border. Sheets and dialogs get one soft shadow.
- **Motion:** Hairline defaults, respecting `prefers-reduced-motion`.
- **Icons:** Hairline icon set (`@hairline/icon-*`, outline at 20px, solid when active), with lucide-react as a fallback because Hairline components depend on it.

## Hairline UI component map

| Need | Hairline component | Use in PULSE | Adaptation |
|---|---|---|---|
| Desktop nav | `sidebar` | App shell ≥768px (rail at tablet) | Strip workspace switcher; PULSE wordmark |
| Page top | `page-header` | Every page title + actions + section tabs | |
| Section switching | `segmented-control`, `tabs` | Range 7d/30d/90d, Day/Week, meal tabs | |
| Today rings | `activity-rings` | Plan %, Protein, Water (week strip below) | Accepts `null` for future days ✓ |
| Macros | `dot-meter` | Protein / Carbs / Fat / Fibre + kcal total | |
| Water | `liquid-log` | Water vessel, goal, undo | One `step` only, so 150/500/custom chips sit beside it and call the same `onLog` |
| Week planning | `week-calendar` | Plan > week, drag to move/resize planned activities | `busy` = fixed items; `onUpdate` → reschedule use case |
| Time entry | `time-picker`, `wheel-picker` | Planned/actual time edit, bedtime/wake | |
| Dates | `date-picker`, `date-range-picker` | Measurement date, custom analytics range, export range | |
| Numeric logging | `stepper-input`, `number-roll` | Reps, weight (2.5 kg steps), food quantity; animated figures | |
| Scales | `segmented-control` (1–5) / `rating-input` | Check-in scales | Prefer labelled segmented 1–5 |
| Inline edits | `inline-edit` | Activity title, notes, set values | |
| Reordering | `sortable-list` | Routine template item order | |
| Row actions | `swipe-actions` | Swipe a timeline row: Skip / Reschedule; meal entry: Delete | Mirror with visible buttons for keyboard users |
| Status | `status-capsule`, `badge` | Activity "In progress", sync status pill | |
| Feedback | `toast-stack`, `alert`, `empty-state`, `skeleton` | Undo toasts, pain warning, empty days, loading | |
| Surfaces | `sheet`, `dialog` | Mobile logging sheets, confirm shift, destructive confirms | |
| Charts | `trend-chart`, `steps-chart`, `compare-bars`, `activity-heatmap`, `sparkline` | Insights (complete series), steps vs goal, this vs last week, consistency heatmap, inline trends | Series with gaps → Recharts |
| Onboarding | `steps-form`, `steps` | 6-step onboarding | |
| Settings | `settings-form`, `switch`, `select`, `timezone-picker` | Me > Targets, Notifications, Profile | |
| API tokens | `api-keys` | Me > API (show secret once, prefix after) | |
| Photos | `drop-zone`, `image-compare` | Upload progress photo; compare two dates | |

**Built in-house (no Hairline match, confirmed by search):** mobile bottom tab bar, vertical day timeline (Hairline `timeline` is a Gantt-style dependency chart), workout and rest timers, run-interval timer, body-area selector (SVG front/back silhouette), sync status indicator. These are composed from Hairline primitives (`button`, `badge`, `number-roll`, `progress`) so they look the same.

---

## Screen blueprints

### 1. Daily Command Centre (desktop ≥1024)

```
┌ sidebar ┬──────────────────────────────────────────────────────────────┐
│ PULSE   │ Monday, 30 November              ● Synced 07:42     [+ Log]  │
│         │ Good morning                                                  │
│ ▣ Today │──────────────────────────────────────────────────────────────│
│ ▢ Plan  │ NOW                                   │ TODAY                │
│ ▢ Train │ Gym — Full Body A          [In prog.] │  ◎◎◎ activity-rings  │
│ ▢ Nutri │ 06:12 → planned 06:10–07:25   0:34:10 │  Plan 46% · Prot 22g │
│ ▢ Insig │ [Open workout]  [Complete]            │  Water 0.75 / 3 L    │
│ ─────── │ NEXT  Cooldown 07:25 · Breakfast 09:30│  week strip M T W…   │
│ Health  │───────────────────────────────────────│──────────────────────│
│  Sleep  │ QUICK  [+250ml] [+500ml] [Meal] [Check-in] [Steps] [Pain]    │
│  Body   │───────────────────────────────────────│ Sleep   7h 12m  ↘ tgt│
│  Assess │ TIMELINE                     [Adjust] │ Steps   —  (log)     │
│         │ ✓ 05:00 Wake up         05:08  +8m    │ Recovery  energy 4/5 │
│ ─────── │ ✓ 05:10 Preparation & hydration       │ Macros  dot-meter    │
│ Me      │ ✓ 05:40 Pranayama       12m           │  P ▪▪▪ C ▪▪ F ▪ Fi ▪ │
│         │ ● 06:10 Gym — Full Body A  in progress│                      │
│         │ ○ 07:25 Cooldown                      │                      │
│         │ ○ 09:30 Breakfast                     │                      │
│         │ ○ …  (completed collapse ▾)           │                      │
└─────────┴───────────────────────────────────────┴──────────────────────┘
```
- Hierarchy: **Now** (the single most important thing) → quick logging → timeline → today's numbers.
- Timeline rows: planned time in muted ink, actual time and delta in ink. Done rows collapse after 3 so pending stays visible. Hairline rules, no cards.
- "Adjust" opens the shift preview (screen 4 behaviour).
- Empty/loading: skeleton rows. If no plan exists for the day: "No plan for today. Use *Gym day* template?"
- Offline: the sync pill reads "Offline · 3 pending", and everything stays interactive.

### 2. Daily Command Centre (mobile)

```
┌──────────────────────────────┐
│ Mon 30 Nov      ●Synced  (◯) │
│ Good morning                 │
│┌────────────────────────────┐│
││NOW  Gym — Full Body A      ││
││In progress · 0:34  [Open ▸]││
││Next: Cooldown 07:25        ││
│└────────────────────────────┘│
│ [+250] [+500] [Meal] [✓ In]  │ ← horizontal scroll quick row
│ ◎◎◎ Plan 46% Prot 22g Water… │ ← compact activity-rings
│ TIMELINE           Adjust ▸  │
│ ✓ 05:00 Wake up     +8m      │
│ ✓ 05:40 Pranayama            │
│ ● 06:10 Gym A   in progress  │ ← swipe ⟵ Skip / Reschedule
│ ○ 09:30 Breakfast     Log ▸  │
│ ○ 13:30 Lunch                │
│ ─────────────────────────── │
│ Sleep 7h12 · Steps — · Energy│
├──────────────────────────────┤
│ Today Plan Train Nutri Insig │ ← bottom tabs + safe area
└──────────────────────────────┘
```
- Tap a row → activity sheet. Long-press → quick actions. Swipe left → Skip/Reschedule (with visible buttons in the sheet too).
- Thumb zone: the primary actions (Start/Complete, quick logs) sit in the lower half when scrolled.

### 3. Weekly routine calendar (`/plan`)

```
┌ Plan ─────────────── [Day|Week]  ‹ 30 Nov – 6 Dec ›  [Templates] ┐
│      Mon(Gym A) Tue(Run) Wed(Gym B) Thu(Run) Fri(Gym C) Sat Sun   │
│ 05 ▇ Wake      ▇ Wake    ▇ Wake     …                             │
│ 06 ███ Gym A   ██ Run    ███ Gym B                                 │
│ 09 ▇ Breakfast …                                                   │
│ 13 ▇ Lunch  ░ Work (fixed, busy hatch)                             │
│ …                                                                  │
└────────────────────────────────────────────────────────────────────┘
 Day header chip = template applied; tap → change template for that day only.
```
- `week-calendar` with `startHour=4`, `endHour=23`, `step=5`. Fixed items render as `busy` (can't be dragged). Dragging an item changes **that day's** PlannedActivity only. The template stays untouched unless the user picks "Apply to template".
- Templates list: name, recurrence summary ("Mon · Wed · Fri"), item count. The editor uses `sortable-list` rows with time and duration and a fixed/optional toggle.
- Mobile: Day view by default (1-column calendar), and a swipe changes the day.

### 4. Activity detail & timeline (sheet on mobile, side panel on desktop)

```
┌ Breakfast ────────────────────────── Upcoming ┐
│ Planned   09:30 – 10:00   (30 min)    [Edit]  │
│ Actual    —                                     │
│ [▶ Start]   [✓ Done now]   [Skip]  [Reschedule]│
│ Linked: Meal · Breakfast (0 items)  Log food ▸ │
│ Notes  inline-edit                              │
│ History                                         │
│  · 07:52 rescheduled 09:00 → 09:30 (overran)   │
└─────────────────────────────────────────────────┘
```
- State machine (domain, unit-tested): `upcoming → in_progress ⇄ paused → completed`; `upcoming|in_progress|paused → skipped`; `completed|skipped → upcoming` (reopen); reschedule allowed in upcoming/paused. "Done now" on an upcoming activity sets the actual start = end = now, then asks for the duration or uses the planned one.
- Time correction: tap the Actual time → `time-picker`. Writes a `time_corrected` event plus an audit entry.
- **Shift remaining day** dialog: list of affected items as `old → new`, locked items with a 🔒, "doesn't fit" items with Skip/Shorten choices, [Cancel] [Apply]. Undo toast for 10s (batchId).

### 5. Active gym workout (`/train/session/[id]`)

```
┌ ✕  Full Body A · Week 3       0:42:18   [Finish] ┐
│ ① Goblet squat   ② RDL   ③ Inc DB press   ④ …     │ ← exercise strip
│───────────────────────────────────────────────────│
│ GOBLET SQUAT          quads · glutes · DB          │
│ Target 3 × 8–12 @ RPE 7–8   Rest 90s               │
│ Last time (23 Nov): 20kg × 12, 12, 10              │
│ PB: 22.5kg × 10                                    │
│ SET  KG        REPS     RPE                         │
│ 1   [20.0]    [12]     [7]   ✓                      │
│ 2   [20.0]    [11]     [8]   ✓                      │
│ 3   [ 20 ±]   [ 12 ±]  [ - ] [Log set]              │
│ + Add set   ⇄ Substitute   Notes                    │
├───────────────────────────────────────────────────┤
│ REST 1:12 ━━━━━━━━━░░░  [-15] [+15] [Skip]          │ ← sticky
└───────────────────────────────────────────────────┘
```
- Inputs default to the previous set's values, so logging a set is one tap. `stepper-input` steps 2.5 kg / 1 rep. Long-press to accelerate.
- The rest timer starts on Log set. It uses wall-clock timestamps (survives a screen lock or reload), with vibration and sound at 0 where allowed. A Wake Lock keeps the screen on during the session where supported.
- Progression hint (rule-based): "All sets hit 12 at RPE ≤8 → try 22.5 kg next time."
- Finish → sheet: session RPE (1–10), notes, "any pain?" (opens the body map). Then the linked PlannedActivity is completed with the actual times.
- Desktop: exercise list on the left (with completed counts), focused exercise on the right.

### 6. Running session (`/train/run/[id]`)

```
┌ ✕  Run-walk · 8 × (1:00 run / 1:30 walk)   [End] ┐
│              RUN                                   │
│             0:38                                   │ ← big Newsreader numerals
│        remaining in interval                       │
│ Interval 3 of 8 ▪▪▪▫▫▫▫▫   Next: Walk 1:30          │
│ Elapsed 5:38 / 20:00                               │
│        [❚❚ Pause]      [Skip interval]             │
└───────────────────────────────────────────────────┘
After: distance (km), duration (auto), avg HR (optional), surface, outdoor/treadmill,
RPE, discomfort? → body map. Pace auto-computed and shown, never typed.
```
- No GPS in v1 (honest about it): distance is manual or from the treadmill. Audio cues at interval changes, plus vibration.
- Progression guardrail: next week's prescription ≤10% more total run time, and the "Increase" suggestion is blocked if shin/calf pain was logged in the past 7 days.

### 7. Nutrition dashboard & meal logging (`/nutrition`)

```
┌ Nutrition   ‹ Mon 30 Nov ›                                   ┐
│ 1,184 / 2,200 kcal  (≈ includes 2 estimates)                  │
│ dot-meter: Protein 64/130–145g  Carbs 140g  Fat 31/60–70g  Fibre 14/30g
│ ┌ liquid-log: Water 1,250 / 3,000 ml ┐ [+150] [+250] [+500] [Custom]
│ BREAKFAST  09:34                         412 kcal · P 28g  [+]│
│   Moong dal chilla ×2 pc · Curd 1 katori · Plant protein 1 sc │
│ LUNCH      —                             Log ▸  (planned 13:30)│
│ SNACK / DINNER …                                               │
└────────────────────────────────────────────────────────────────┘
Log sheet:  [Search foods……]  Recent | Favourites | Meals | Recipes
            Usual breakfast   412 kcal  [Add]
            Roti (1 pc ≈ 40g) 120 kcal  [Add]  → qty stepper + unit select
            [+ Create custom food]
```
- Protein shows a target **band** (130–145): under, in, or over the band, written in words.
- Each meal row expands to its entries. Swipe to delete (with an undo toast). Tap an entry to change the quantity, and the macros recompute from the snapshot basis.
- "Copy yesterday's lunch" and "Repeat meal" actions. Estimates are marked "≈" with a tooltip about data quality.

### 8. Sleep & recovery dashboard (`/me/sleep`, `/me/recovery`)

```
┌ Sleep & Recovery                 [7d|30d|90d]      ┐
│ Last night  7h 12m   (target 7h30–8h)   quality 4/5 │
│ 22:08 bed → 05:20 wake   onset ≈22:20  1 awakening  │
│ Duration bars (Recharts, gaps = missing) w/ target band│
│ Consistency: bedtime ±18 min · wake ±9 min (7d)     │
│ ─────────────────────────────────────────────────── │
│ Check-in today ✓  Energy 4 · Mood 4 · Stress 2 · Soreness 3 …
│ Recovery trend (7-day avg of check-in, sparkline)   │
│ Pain log   ⚠ calf (R) logged 3× in 7 days → banner  │
│  · 28 Nov  Calf R  4/10 ache · after run  [view run]│
│  [+ Log pain] → body map (front/back SVG, tap area, L/R toggle)
└─────────────────────────────────────────────────────┘
```
- Check-in: one screen, 7 rows of labelled 1–5 segments, optional note. Submit in under 60 seconds. Prefilled from yesterday? No: neutral blank, so it doesn't bias answers.
- Pain warning copy: "Calf discomfort has come up 3 times this week. Consider easing running intensity and getting it checked by a physiotherapist or doctor if it continues." (no diagnosis).

### 9. Health metrics & body measurements (`/me/body`)

```
┌ Body          [Metrics | Measurements | Photos]       ┐
│ Weight 78.0 kg  7-day avg 78.3  · 30d Δ −0.6 kg        │
│ trend-chart / Recharts (daily points + 7d avg line)    │
│ Body fat 29.2% (smart scale: estimate)  ·  SMM 29.5 kg │
│ RHR 56 bpm · VO₂max 43 (watch estimate)                │
│ [+ Add entry] → type, value, unit, date/time, source   │
│ Measurements table: site · latest · Δ since baseline   │
│  Waist (navel) 38.0 in  · Narrowest 37.0 · Chest 38 …  │
│ Compare: [date A] vs [date B]  → compare-bars          │
│ Photos (private): grid → image-compare slider          │
└────────────────────────────────────────────────────────┘
```
- Every value shows its source. Body-composition values from consumer devices carry an "estimate" tag.
- Photos: private bucket, signed URLs, blurred thumbnails until tapped (a privacy veil in public places).

### 10. Analytics & progress (`/insights`)

```
┌ Insights   [7d|30d|90d|Custom]   compare to previous ☐   ┐
│ This week: 18/22 activities · 3/3 gym · 2/2 runs · P avg 128g
│ ─ Body ─  Weight (7d avg) · Waist · Body fat               │
│ ─ Training ─ Weekly volume (compare-bars) · Run minutes · Est. 1RM per lift
│ ─ Habits ─ activity-heatmap (routine adherence) · Sleep · Water · Steps
│ ─ Nutrition ─ kcal vs target band · protein band hit-rate  │
│ Reports ▸ Week 48 · November                              │
└───────────────────────────────────────────────────────────┘
```
- Every chart shows its "n days with data / range" and renders gaps as gaps.
- Trend language is gated: a direction ("trending down") is only claimed with at least 14 days of data and a rolling-average change above a threshold. Otherwise it says "not enough data yet".
- `/insights/[metric]` is a single-metric deep dive with a table of entries (editable).
- Reports: rule-based summaries ("Protein target met 4 of 7 days, up from 2"), with no health conclusions.

### 11. Profile & settings (`/me`)

```
┌ Me                                       ┐
│ ◯  <name> · 26 · 174 cm        [Edit]    │
│ Targets        2,200 kcal · P 130–145g ▸ │
│ Routine & sleep  wake 05:00 · bed 22:00 ▸│
│ Units & timezone  in/kg · Asia/Kolkata  ▸│
│ Notifications   4 on · quiet 22:00–05:00▸│
│ Sync & offline  Synced 07:42 · 0 pending▸│
│ Export data                             ▸│
│ API access      1 token                 ▸│
│ About · Not medical advice · Sign out    │
└──────────────────────────────────────────┘
```
- `settings-form` (switches save immediately, text edits batch into a save bar). Target edits ask "Apply from today / from date…" and write TargetHistory.
- Notifications page explains platform limits plainly (iOS needs the app installed to the Home Screen, iOS 16.4+).

## Global states
- **Loading:** skeletons shaped like the content, never a full-page spinner.
- **Empty:** `empty-state` with one clear action ("Log your first weight").
- **Offline:** an app-level pill plus a subtle banner on screens whose data is stale ("Showing data from 07:42").
- **Error:** inline `alert` with Retry. Sync failures appear in Me > Sync with each failed op and Retry / Discard (discard needs confirmation and keeps a copy in the export).
- **Accessibility:** semantic landmarks, visible focus, 44px touch targets, keyboard paths for every swipe and drag action, Hairline's live-region announcements kept on.
