# Gym in Pulse

This is a web integration of [openGym 1.4.7](https://github.com/DuarteSantos8/openGym/tree/1160bc003c7f568482331a089dcba18e6a472036). It covers personal gym training. It does not replicate all of the upstream products and services.

## Where to start

Open **Train → Gym** on the web or in the Pulse Android wrapper. Use **Plan → Load starter plan** to choose an editable schedule. **Import → Training plans** offers 13 more plans and adds their routines without replacing your schedule. **Start** works on a rest day too. For a recorded Pulse or watch session choose **Import** and select the session by date. This creates a copy for analysis in Gym. Changes to that copy stay in Gym. The **‹ Pulse** link waits for pending sync.

## Feature inventory

“Included” means the implementation is present in the distributed browser client. Only the checks in the verification section have been exercised for this release. “Partial” identifies a difference in Pulse. “Open” identifies a remaining gap.

| Area | Status | Details |
|---|---|---|
| Catalogue | Included | 5,632 entries, 922 legacy ID mappings, text, instructions, translations, aliases, favourites, equipment and muscle filters, body maps, skill ladders, substitutions and custom exercises |
| Demonstrations | Partial | 196 matched two-frame guides using Free Exercise DB, anatomy illustrations for the rest. No Gym visual clips, HD packs, or figure-specific exercise recordings. Some entries have no classified target. |
| Planning | Included | Eight editable starter choices, extra plans, weekdays, rotations, queues, overrides and rest days, multiple sessions, week start, programmes, phases, deloads, routine folders, backups for unavailable exercises |
| Workout | Included | Freestyle or guided, card/list layouts, weights, timed holds, cardio, distance, assisted and bodyweight, unilateral work, warm-ups, supersets, circuits, pyramids, drop sets, rest-pause, clusters, RPE/RIR, live volume and records, copy/delete, notes, early finish |
| Equipment and timers | Partial | Gyms, profiles, plate calculator, load increments, machine stacks, automatic warm-ups, on-screen timers and foreground alerts. No native lock-screen timer or background rest push in the Gym client. |
| Progression | Included | Linear, Greyskull LP, double, triple and timed progressions, rep ranges, stall and deload handling, suggested next targets |
| Statistics and motivation | Included | Progress curves, one-rep maximum estimates, effort, records, muscle volume/recovery, structural balance, strength levels, heatmap, frequency, streaks, badges, challenges and recaps |
| Body and journal | Partial | Weight, goals, measurements, daily form, notes, photos and comparisons in Gym. No automatic overwrite of Pulse body metrics. Local files stay on the device. |
| History | Included | Edit, move or add past sessions, review sets, compare sessions and recalculate progress in Gym |
| Preferences | Partial | Module controls, languages, RTL, themes, seasonal effects, accessibility, layouts and tutorials. Pulse controls identity, device pairing, reminders and web deployment. |
| Check-in and form media | Partial | Membership code cards, browser file imports and local media subject to browser support. Camera, recording and file pickers need device testing. No native NFC launch or arrival detection. |
| Files | Partial | Client file importers for FitNotes, Strong, Hevy, Anneal, Gravl, Liftosaur, Liftoff, StrongLifts, Fitbod, JEFIT, CSV, Apple Health weight and Strava archives. File backups, sharing, spreadsheet and print tools depend on browser capabilities. No API key imports, cloud media mirror or WebDAV. |
| Sync and identity | Partial | Pulse session, per-user local store and server document, revision checks, client merge, exports, cascade deletion. Connection required to open. No anonymous standalone mode, openGym pairing, OIDC, passkeys, native encrypted account switching or openGym server management. |
| Today and Train | Partial | Planned exercises, sets, reps, seconds and rests on the timeline. The client sends 42 days of effective schedule on save, then Pulse falls back to date overrides and weekdays. Completed workouts project into Pulse sessions and sets. Existing Pulse programmes remain separate. |
| Watch | Partial | Pulse Wear OS can download the ordered exercises, reps, durations and rests. Up to 12 Gym routines within the existing 16-workout response and 119-step limit per routine. Live handoff transfers up to 119 remaining ordinary timed or rep sets, starting with the next unchecked set. The watch controls the workout and sends progress, heart rate and the final recording to Pulse over HTTPS. No simultaneous editing, advanced intensifiers, distance sets or openGym watch protocol. Watch sensors use Pulse's existing recorder. |
| Tempo | Partial | Up to three recent Gym sessions for training questions. Existing trainer reads completed Pulse exercise sets. No equivalent to openGym Coach provider selection, scheduled reviews, proposal application, AI routine search or MCP connector. |
| Health Connect | Partial | Android 14+ opt-in foreground sync of daily steps, latest weight and resting heart rate, plus export of recent workouts and available heart samples. No background sync or reverse workout import. |
| External providers | Open | Native Apple Health, third-party health sources, direct Strava sync, Hevy API, calendar subscription, signed webhooks, Home Assistant, n8n, ntfy, OpenNutrition and remote MCP |
| Other native clients | Open | iPhone/iPad, Apple Watch, Garmin Connect IQ and Zepp apps, complications, Live Activities, AirPods heart rate, Siri/Shortcuts, native voice assistant commands, deep-link registration and gym-specific widgets |
| Multi-user and administration | Open | Shared community catalogue, trainer/member links, categories, permissions, consent, budgets, admin dashboard, invites, presence, server tokens, federation and self-hosted deployment options |

## Storage and ownership

The independent browser application communicates with Pulse via authenticated HTTP. User IDs come from the verified session. Writes also require the original account header. The server stores one revisioned document per account, with a separate plan projection for fast timeline and watch reads. No public database grants are required. Full sync requests are limited to 4,000,000 bytes. Form recordings and local media are outside this document. Export them before clearing device storage. A user with an unusually large history should check sync status before switching devices.

Pulse only mirrors finished workouts. Deleting a mirrored workout in Gym soft-deletes that session in Pulse. The reverse import lists up to 40 recent eligible Pulse gym sessions with sets or watch segments. A copied session is never mirrored back. The richer source remains in Gym. Session notes, ordinary sets, drops, per-side effort, weights and duration can be read in Pulse. Date-only legacy workouts use local noon for timeline placement.

## Verification and maintenance

- Run `pnpm test`, `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm build` and the Gym Playwright spec. The browser spec uses a synthetic account and the packaged assets. The PostgreSQL integration test checks conflicts, isolation, updates, imports and removal.
- Manually smoke-tested plan loading, additional routine import, watch copy, exercise catalogue, progress, history, settings, calculators, measurements, check-in, home and muscle views in Chromium at 390 px. Physical devices, cold offline startup, camera and individual language packs have not been verified.
- Pulse stages the browser build and [corresponding source](/gym/source.html) with `scripts/stage-gym.mjs`. The source archive contains the modified code, build instructions, exercise text and licenses. Keep the source and compiled archives together. See [upstream notices](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/NOTICE.md) and [modules](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/docs/MODULES.md).
- To refresh, use a clean checkout of the pinned source without catalogue/media, install frontend dependencies with `npm ci --ignore-scripts`, run the absolute path to `vendor/gym/prepare.mjs` from the upstream root with the absolute path to `wear/app/src/main/assets` as the argument (requires webpmux), then build the frontend. Package only index.html, assets and guides from dist. Keep the modified client source, build scripts, catalogue text, routine JSON, notices and licenses publicly available. Never stage the upstream service worker, private files or restricted media.
