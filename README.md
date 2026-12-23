# Matchweek

Plan your lifting week around the days you compete, with the evidence shown.

Matchweek is an independent companion for [Hevy](https://www.hevyapp.com). It is for amateur and semi-pro athletes who lift **and** have a match or a race in the same week: football and 5-a-side, basketball, volleyball, handball, tennis, padel, running, cycling, swimming, grappling. You say when you compete; it arranges your own Hevy routines around those days, cuts down the session that still lands too close, and shows the rule, the strength of the evidence and the sources behind every call.

**Keep Hevy and keep your own routines: no new app, no new programme, no subscription.** Other tools for athletes who lift hand you their plan and their logbook. Matchweek adapts the routines you already run, where you already log them. It is free and connects through Hevy's own sign-in (OAuth), so there is no API key to copy.

Not operated, sponsored or endorsed by Hevy. Not medical advice.

## What it does

- **Understands the sport by what it loads.** Eleven sports, each described by its load on legs, shoulder and upper body, trunk, and jumping and sprinting, plus an "Other sport" you describe yourself. Rules follow those profiles, not the sport's name. Each sport has rules of its own where studies exist: running goes by race distance and counts calf work; tennis by singles or doubles and match length; swimming has no leg rule and a shoulder rule; grappling keeps pulling to failure two days from a competition; cycling tells a steady race from a sprint-heavy one, keeps jump sets three days from a race and notes a leg session in the hours after a hard ride; padel gives a long day of play two days. Where no study measures recovery (a 10K, handball after a single match, padel once the players have left the court) the evidence page says the hours are judgement; boxing and kickboxing, where nothing at all was found, were removed rather than given a number. Practices count for less than competitions everywhere.
- **Plans across the Monday.** A marathon last Sunday still decides this week; a race next Monday makes this weekend the days before it; from Sunday evening you can plan next week. A day that is both the day after one match and the day before another shows both labels (MD+1 / MD-1).
- **Reads routines by content.** Leg, upper-body and trunk load come from each exercise's muscle group and working sets (weight only tells loaded work from bodyweight work); equipment tells gym routines from home routines. A routine called "Workout 3" is read as well as one called "Legs".
- **Looks at several weeks.** A sudden jump in leg sets is held near your usual week; the first weeks after a break step up; a lighter week is suggested after a long block. No injury-risk number, ever.
- **Reads your week in match-day terms.** "Hard legs 36 h before your volleyball match (MD-1)" rather than a generic fatigue score.
- **Places your routines.** A small exhaustive search puts each routine in the slot where it breaks the fewest rules.
- **Changes as little as it can.** Your week stays as you planned it. Only a session a rule objects to, or whose equipment does not match its day, is touched: a small cut keeps it on its day, a big one moves it, and only to a day where no rule objects and the equipment is.
- **Knows gym days from home days.** You say where you lift each day; what a routine needs is read from its exercises (machines, barbells and cables need a gym). A gym routine never lands on a home day.
- **Checks its own plan.** The finished plan is checked again: equipment matches the day, nothing was moved to a day a rule objects to, no exercise gained sets or was left with one. A plan that fails cannot be sent.
- **Trims the way a coach would.** Accessory leg exercises go first and go completely; the main lifts that stay keep two or three sets (a later main lift is left out only when the cap still is not met); nothing is left with a single set; the weight stays on the bar.
- **Shows its working.** Every rule is written down in the evidence document with its grade; the planner applies most of them, some are statements of what the app will not do, and the evidence page says which are suggestions only or not automated, each with an evidence grade, the population that was studied and links to the papers. The [evidence page](docs/evidence.md) also lists what the app cannot tell you.
- **Looks back.** For your recent match days: how many leg sets you did in the 24, 48 and 72 hours before.
- **Works on Hevy's free plan.** A free account holds four routines. Nobody is asked which plan they are on and the subscription is never read: with more than four routines the whole week is copied; otherwise Matchweek tries, and if Hevy says the account is full it copies only the changed sessions and lists the ones to do from your own routines. It is a summary, not an error.
- **Knows a one-off race from a weekly match.** An event can repeat every week or sit on a date. Mark it as the big one and lifting in the two weeks before it is tapered to about half the sets at the same weight.
- **Writes to Hevy only when you say so, and only in its own folder.** One confirmation copies the whole week into a "Matchweek" folder, each session named for its day and match day ("Wed · MD-1 · Lower body (lighter)"). Sending again updates those copies instead of adding more. Your own routines are never edited or deleted: the server records the ids of the routines it created, and before any update it reads the routine from Hevy again and refuses unless it is one of those and still in that folder.
- **Shares a team's fixtures with one link.** One player enters the team's matches and practices and creates a link; teammates open it, add the fixtures to their own week and connect their own Hevy. The link carries the fixtures and an optional team name, nothing else: no names, no routines, nothing from Hevy. Its address is a 256-bit random value stored only as a keyed hash, and its owner can switch it off at any time.
- **Try it without an account.** `/demo` runs the planner on a made-up athlete.

There is no AI model in the loop. The plan comes from fixed rules in [`src/lib/engine`](src/lib/engine), which are plain TypeScript with tests.

## How it works

```
Browser ──► SvelteKit server ──► Hevy API (OAuth 2.0, three scopes)
   │              │
   │              ├─ SQLite: encrypted tokens, your week, 24 h encrypted cache
   │              └─ send: server recomputes the plan, then writes copies to the Matchweek folder
   └─ rule engine runs in the page (same code the server uses before writing)
```

| Path | What lives there |
| --- | --- |
| `src/lib/engine` | Rule engine: classify routines, evaluate a session against events, plan the week |
| `src/lib/evidence` | Rules and sources, generated from `docs/evidence.md` |
| `src/lib/server` | OAuth client, encrypted store, cache, send-to-Hevy |
| `src/routes` | Pages and endpoints |
| `e2e` | End-to-end tests against a local synthetic stand-in for Hevy |
| `docs` | Product spec, evidence base, security notes |

Hevy permissions requested: read workouts, read exercises, read and write routines (the app writes only to its own copies). See the in-app privacy page for what is stored and for how long.

## Run it locally

Needs Node 26 or newer.

```sh
npm ci
cp .env.example .env    # then fill it in, see below
npm run dev
```

`.env` needs a Hevy OAuth app (client id and secret, redirect URI `http://localhost:5173/auth/callback`) and two random keys:

```sh
openssl rand -base64 32   # TOKEN_ENC_KEY
openssl rand -base64 32   # SESSION_SECRET
```

The demo at `http://localhost:5173/demo` works without any Hevy credentials.

## Checks

```sh
npm run check      # types
npm test           # unit tests: engine, store, Hevy client, look-back, trimming
npm run test:e2e   # browser tests; starts its own app and a fake Hevy
```

## Deploy

`Dockerfile` and `deploy/compose.yml` run the app as an unprivileged user on a read-only filesystem, with its port bound to `127.0.0.1`. Put a TLS-terminating reverse proxy in front and set `ORIGIN`, `APP_ORIGIN` and `HEVY_REDIRECT_URI` to the public https address.

## Security

See [docs/SECURITY.md](docs/SECURITY.md) for the threat model and controls. To report a problem, open an issue without sensitive details.

## License

MIT
