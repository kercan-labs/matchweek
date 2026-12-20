# Matchweek — product requirements

_Working name: **Matchweek** (an independent companion for Hevy). Category: Best Niche Solution._

## 1. Who it is for

People who lift **and** play a team or court sport every week — volleyball, football / 5-a-side, basketball, padel — at a recreational or amateur level. They have no strength coach. Their gym programme was written as if the sport did not exist, and their sport schedule was fixed by a league or a group chat.

### Sample athlete (made up, used in tests and the demo)
- Lifts **Tue, Wed, Thu at 07:00**.
- **Tuesday evening: 5-a-side football. Thursday evening: volleyball.**
- Routines already exist in Hevy.
- Consequences the product must handle, not hide:
  - Two of three lifting sessions fall on the **same day** as a match, about 12 hours before it.
  - The only non-match lifting day (Wed) sits roughly 12 hours **after** football and 36 hours **before** volleyball.
  - There is no "free" day inside the Tue–Thu block, so the answer cannot be "move leg day to Saturday" unless the user offers Saturday. The product must work inside fixed slots first and only then suggest a new slot.

## 2. Job to be done

> "Given the days I play and the days I can lift, tell me which of my routines goes where, what to trim on the days that collide, and why — then put that week into Hevy so I just open the app and train."

## 3. Core loop

1. **Connect Hevy** (or open **demo mode**, which uses a synthetic athlete and never calls Hevy).
2. **Set the week** (one screen, under a minute): sports, match/practice days and start times, how hard each one is (match / practice / casual), and lifting slots. The lifting slots are pre-filled from the weekdays and hours the user's recent Hevy workouts actually happened, shown in the browser's time zone.
3. **See the week**:
   - Each existing routine gets a **load profile** computed from its exercises (lower-body heavy, jump/plyometric, hamstring-dominant, overhead/shoulder, upper pull, trunk …) using Hevy's exercise-template muscle groups.
   - The planner assigns routines to lifting slots to minimise conflicts with the **rule set** (see `evidence.md`), then lists what remains: e.g. "Thu 07:00 – overhead pressing 12 h before volleyball → keep the session, cut overhead sets by half, stop 2–3 reps short of failure".
   - **Every flag and every adjustment shows its rule, the evidence grade and the source.** Tapping it opens the citation.
4. **Look back**: for the last 8 weeks of real workouts, a strip per match day showing lower-body and shoulder hard sets in the 24 / 48 / 72 hours before it. States clearly that match days are inferred from the schedule the user entered.
5. **Send to Hevy** (optional): preview a diff — which new routines will be created, with every changed set highlighted — then, on confirmation, create them in a new "Matchweek" routine folder. Originals are never edited. Nothing is ever deleted in Hevy.
6. **Leave cleanly**: "Disconnect & delete my data" removes tokens, schedule and cached data immediately.

### The first minute
Connect → the schedule screen is already pre-filled from workout history → one tap → a week view with the two or three collisions that matter, each with a concrete fix and a source. Target: under 60 seconds from consent to that screen; first data under 3 seconds after the redirect for a two-year history (fetch the newest 8 weeks first, the rest lazily).

## 3a. Rule set

The planner applies the 16 rules in `evidence.md` (R1–R16). Product consequences:

- **Wording.** Hour thresholds are conservative rounding of published findings, not prescriptions from the papers. The UI says "based on …", shows the evidence grade (Strong / Moderate / Limited / Expert consensus) and the population studied, and links the source. Most studies are in trained or elite, mostly young male athletes; the app says so once, plainly, on the evidence page and in the rule detail.
- **Verification level.** Sources were checked against their PubMed records and abstracts, not full texts. The evidence page states this.
- **Sport differences drive different output.** After football / 5-a-side: no hard legs for 48 h (R5). After basketball: 24 h, prefer 48 h (R6). After volleyball or padel: 24 h (R7, R8 — limited evidence, labelled as such). Before any match: no hard lower-body session within 48 h, 72 h if high-volume or to failure (R1).
- **Trim before move.** When a slot cannot move, the planner trims: leg sets 2–3 reps short of failure, fewer sets, load kept (R2, R11, R12); same-day morning sessions short and non-fatiguing, finished 6–8 h before the match (R10); day-before sessions light (R9).
- **Sport-specific additions** are suggestions, never auto-inserted: Nordic hamstring / Copenhagen adduction weekly for football (R13); no extra gym jumps in heavy court weeks for volleyball and basketball (R14); shoulder external-rotation and scapular work for hitters and padel (R15).
- **Hard limit (R16).** No individual injury-risk score. Any mention of pain points to a clinician.
- **Collision priority.** When every slot is restricted, rules are ranked as in `evidence.md`; the plan states which rule it could not satisfy and why.

### Worked example: the sample athlete
Tue 5-a-side 21:00, Thu volleyball 20:30, gym Tue/Wed/Thu 07:00, routines Push / Pull / Legs (10 working leg sets, one to failure).

A full leg session breaks a rule in every slot: Tuesday it is a same-day session (R10) and inside 72 h of volleyball (R1); Wednesday it is 9 h after 5-a-side (R5) and 36 h before volleyball (R1); Thursday it is a same-day session (R10) and 33 h after 5-a-side (R5).

The planner's output (covered by the golden test in `src/lib/engine/engine.test.ts`):
- **Tue 07:00 — Push.** No finding.
- **Wed 07:00 — Legs, trimmed** to 4 working leg sets, none to failure. Remaining: one note, "day before a match: light only" (R9). The post-match rule restricts *hard* leg work only, so a light session the morning after 5-a-side is inside the rules.
- **Thu 07:00 — Pull.** No finding; overhead pressing is kept off the volleyball morning (a labelled preference, not an evidence-based rule).
- **Saturday** is the only day on which a full leg session at 07:00 breaks no rule; the app says so.

An earlier hand-written example put the light leg session on Tuesday morning. The planner prefers Wednesday because a same-day session rests on the weakest evidence (R10, Limited) while a light day-before session is standard practice (R9). Neither arrangement has been tested in a study, and the app says that.

## 4. What it deliberately does not do

- No injury prediction, no readiness "score" presented as physiology, no medical advice. Loads are counts of hard sets; the wording says so.
- No comparison between users, no leaderboards, no aggregate statistics (Developer Terms 6d).
- No LLM. All output is deterministic and reproducible from the rule set.
- No workout logging, no replacement for any Hevy screen, no copy of Year in Review, PR lists or muscle charts.
- No body-measurement or profile scopes.
- No programme design from scratch: it rearranges and trims the user's own routines.
- No accounts, emails or passwords of its own: identity is the Hevy connection.

## 5. Data

| Need | Hevy endpoint | Scope |
|---|---|---|
| Recent workouts (dates, exercises, sets, set types) | `GET /v1/workouts`, later `GET /v1/workouts/events` | `read-workout` |
| Muscle groups / equipment per exercise, incl. custom | `GET /v1/exercise_templates` | `read-exercise` |
| The user's routines and folders | `GET /v1/routines`, `GET /v1/routine_folders` | `modify-routine` (includes read) |
| Create the week | `POST /v1/routine_folders`, `POST /v1/routines` | `modify-routine` |

Stored server-side: Hevy user id and username (from the token response), encrypted tokens, the schedule the user entered, and a short-lived cache of workouts/routines/templates. Cache lifetime 24 hours; everything deleted on disconnect; accounts inactive for 30 days are purged.

### Known data limits (shown in the UI where relevant)
- Timestamps are UTC with no time zone → the browser's zone is used and displayed.
- No heart rate, no per-set timestamps, no sport sessions unless the user logged them as workouts → sport load comes from the schedule the user enters.
- Custom exercises may lack useful muscle data → the user can correct a routine's profile by hand; the correction is stored with the schedule.
- Free Hevy accounts are limited to 4 routines → the write step checks first and offers "view only" instead of failing.
- New accounts with 0–3 workouts: the planner still works from routines alone; the look-back explains it needs history.
- Rate limit is shared by all users of the server → 8-week first fetch, lazy backfill, cache, backoff on 429.

## 6. Design direction

- Mobile-first single column; the week is a vertical list of seven days, each showing sport and lifting blocks on a shared time axis. Desktop widens it to a seven-column grid.
- Dark and light themes, system default. Own visual identity: no Hevy logo, wordmark or colours used as branding; "Hevy" appears only in descriptive text ("Connect Hevy", "companion for Hevy").
- Colour carries one meaning only: conflict severity (three levels), always paired with an icon and text for WCAG AA.
- Citations are first-class UI: a small source chip on every rule.
- Charts (the look-back strips) follow the `dataviz` skill.
- No web fonts or third-party scripts; nothing loaded from other origins (keeps the CSP strict and pages fast).

## 7. Technical outline (detail in Phase 3)

TypeScript, SvelteKit with the Node adapter, SQLite on a Docker volume. Server-side OAuth; the rule engine is a pure module with golden tests. Deployed as a non-root container bound to `127.0.0.1` on the host, reached only through Tailscale Funnel.

### OAuth app parameters (to be created by the owner)
- Name: `Matchweek`
- Scopes: `read-workout`, `read-exercise`, `modify-routine`
- Redirect URI: `https://vmi3821750.tailc760fb.ts.net:8443/auth/callback` only (the localhost one was removed on 20 Dec; local runs use the mock Hevy server or the demo)
- Webhook: none

## 8. Out of scope for the judged version
Push notifications, calendar import, team/group features, one-off fixture dates beyond the current and next week, native apps, languages other than English.

## 9. Open questions
- Does Hevy accept a `ts.net` host with a port as a redirect URI? (Unknown until the OAuth app is created.)

### Resolved from the OpenAPI spec (2026-12-19)
- Routine sets carry `type`, `weight_kg`, `reps`, `rep_range`, duration/distance — **no RPE**. Trims are therefore expressed as fewer sets, a lower `rep_range`, converting `failure` sets to `normal`, and a routine note ("stop 2–3 reps short"). The diff preview shows exactly these changes.
- Workouts do **not** include muscle groups; each exercise has only `exercise_template_id`. Classification needs `GET /v1/exercise_templates` (page size 100). Built-in templates are cached once per server; custom ones per user.
- Workouts include `routine_id`, so the look-back can tie a session to the routine it came from.
