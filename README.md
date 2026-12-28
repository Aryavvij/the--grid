# Grid

[![CI](https://github.com/Aryavvij/the--grid/actions/workflows/ci.yml/badge.svg)](https://github.com/Aryavvij/the--grid/actions/workflows/ci.yml)

A personal dashboard I built for my own daily use: habits, gym, runs, food, money, calendar, weekly timetable and projects in one place, with a résumé PDF generator. Full-stack, deployed, and tested.

**Live demo:** <https://the-grid-tracker.vercel.app>. Click **VIEW DEMO**; no sign-up needed. All demo data is fictional.

![Grid home screen](docs/screenshots/home.png)

<!-- TODO: add a 60-second demo GIF here -->

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/runs-pace-zones.png" alt="Runs: pace zones"><br><sub><b>Runs</b>: Strava files read in the browser, pace zones, best efforts, splits</sub></td>
    <td width="50%"><img src="docs/screenshots/nutrition.png" alt="Nutrition quick log"><br><sub><b>Nutrition</b>: type <code>B1, 2x L1 dinner</code> to log meals</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/gym.png" alt="Gym split and training calendar"><br><sub><b>Gym</b>: weekly split, session logger, strength trends</sub></td>
    <td><img src="docs/screenshots/mindgraph.png" alt="Mindgraph"><br><sub><b>Mindgraph</b>: a graph of everything you log, with a time machine</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/habits.png" alt="Habits"><br><sub><b>Habits</b>: daily ticks, streaks, heatmap</sub></td>
    <td><img src="docs/screenshots/finances.png" alt="Finances"><br><sub><b>Finances</b>: budget sectors, expenses, monthly gauge</sub></td>
  </tr>
</table>

## What is inside

| Page | What it does |
|---|---|
| Home | Live clock, past / now / next timetable strip, deadlines, activity heatmap |
| Calendar, Weekly | Events, weekly timetable and tasks, synced to your account |
| Habits | Daily ticks, streaks |
| Finances | Budget sectors, expenses, monthly gauge |
| Gym | Weekly split, workout logging, PRs, strength trends |
| Runs | Import Strava exports (`.fit`, `.gpx`, `.tcx`, `.zip`, `activities.csv`); splits, best efforts, personal bests, route map, six pace zones |
| Nutrition | Meal presets, quick-log, calorie and macro plan, water, trends |
| Work | Project board with progress, study-session log, plan vs actual |
| Résumé | Entries and a PDF generator that reproduces a LaTeX résumé template |
| Mindgraph | Graph of your data with a time machine to view past dates |

## The interesting engineering

- **A Garmin FIT decoder written from the spec**, no library. Handles compressed timestamps, developer fields, chained files and truncated files; checked against Garmin's own SDK and against Strava's own export layout (`js/fuel/fit-decoder.js`, tests in `tests/fit.test.js`).
- **Run analytics from raw tracks**: moving time that ignores pauses, kilometre splits, best efforts as a sliding window, and pace zones measured against a threshold pace estimated from your own best efforts (`js/fuel/runs-parser.js`).
- **Instant page loads**: a stale-while-revalidate cache in IndexedDB, keyed per account, with a version guard so a slow background refresh can never overwrite something you just saved.
- **Résumé PDF renderer** in plain JavaScript that matches a LaTeX template to within about a third of a millimetre (`js/resume-pdf.js`).
- **Security basics done properly**: httpOnly cookie sessions (JWT), bcrypt, Google OAuth, Zod validation on every input route, rate limits, Helmet headers, and error messages that do not leak internals.
- **247 automated checks** run on every push (`tests/`, GitHub Actions).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["Single-page app<br/>vanilla JS: index.html + js/fuel"]
    Cache[("IndexedDB cache<br/>and write queue")]
    Parsers["FIT / GPX / TCX parsers<br/>(run in the browser)"]
  end
  SPA <--> Cache
  SPA --> Parsers
  SPA -- "JSON over HTTPS<br/>httpOnly cookie" --> API
  subgraph Vercel
    API["Express API (serverless)<br/>Zod validation, rate limits"]
  end
  API -- Prisma --> DB[("PostgreSQL<br/>Supabase")]
  API --- OAuth["Google OAuth"]
```

Files you import never leave your browser: they are parsed locally and only the finished numbers are saved.

## Tech stack

Vanilla JavaScript single-page app (no build step), ECharts · Node.js, Express 4 · Prisma 5, PostgreSQL (Supabase) · Vercel (frontend and serverless API) · GitHub Actions.

## Run it locally

```bash
# 1. API (needs a Postgres database; see grid-backend/.env.example)
cd grid-backend
npm install
cp .env.example .env          # fill in DATABASE_URL, DIRECT_URL, JWT_SECRET, Google OAuth values
npx prisma migrate deploy
npm run dev                   # http://localhost:4000/health

# 2. Frontend: static files. Point GRID_API (near the top of the main script in index.html) at http://localhost:4000
python3 -m http.server 8743   # from the repo root, then open http://localhost:8743
```

Run the checks (no database needed):

```bash
cd grid-backend && npm ci --ignore-scripts && cd ..
node tests/run-all.js
```

## Status and known gaps

Grid is a finished, working personal tool, not a polished product. Honest list of what is not there yet:

- **Demo mode and real accounts store data through separate code paths.** Unifying them is the next big cleanup.
- **No password reset email and no delete-account button yet.**
- **A typed "metric engine"** (partial-credit habits, repair tokens) exists on the server but the Habits page does not use it yet.
- Everything is entered by hand or imported from files; there is no phone app, no reminders, and no automatic Strava or bank sync.

## Repository map

| Path | What it is |
|---|---|
| `index.html` | The whole app shell and most pages |
| `js/fuel/` | Runs, Nutrition and Gym PROGRESS (FIT decoder, run maths, cache) |
| `js/resume-pdf.js` | Résumé PDF renderer |
| `grid-backend/` | Express API, Prisma schema and migrations |
| `tests/` | `node tests/run-all.js` runs every suite |
| `docs/` | `GUIDE.md` (user guide), `HANDOFF.md` (how Runs / Nutrition work), `ANTIGRAVITY_HANDOFF.md` (project state) |
| `BLUEPRINT.html` | The original product direction and design tokens |
