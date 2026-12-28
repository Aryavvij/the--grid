# The Grid — Backend API

Node.js + Express + PostgreSQL backend for The Grid personal OS.

## Stack

- **Runtime**: Node.js 22+ (Vercel runs it as a serverless function via `api/index.js`)
- **Framework**: Express
- **Database**: Supabase (PostgreSQL) via Prisma ORM
- **Auth**: JWT (httpOnly cookies) + Google OAuth 2.0
- **Deploy**: Vercel (serverless API) + Supabase (database)

---

## Local Setup

### 1. Install dependencies

```bash
cd grid-backend
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in:
- `DATABASE_URL` + `DIRECT_URL` — from Supabase (see Supabase Setup below)
- `JWT_SECRET` — run `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` to generate one
- `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` — from Google Cloud Console
- `FRONTEND_URL` — your Vercel URL (or `http://localhost:3000` for local dev)

### 3. Set up the database

```bash
# Create and run migrations
npm run db:migrate

# Generate Prisma client
npm run db:generate
```

### 4. Start the server

```bash
# Development (auto-restarts on save)
npm run dev

# Production
npm start
```

Server runs at `http://localhost:4000`
Health check: `http://localhost:4000/health`

---

## Supabase Setup

1. Go to [supabase.com](https://supabase.com) → New Project
2. Name it `the-grid`, choose a strong DB password, pick the closest region
3. Once created, go to **Settings → Database → Connection string**
4. Copy two URLs into your `.env`:
   - **Transaction mode** (port `6543`) → paste as `DATABASE_URL`, append `?pgbouncer=true`
   - **Session mode / Direct** (port `5432`) → paste as `DIRECT_URL`
5. Run `npm run db:migrate` — this creates all tables in your Supabase database

You can verify the tables appeared in **Supabase → Table Editor**.

---

## Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project (or select existing)
3. Enable **Google+ API** and **Google OAuth2 API**
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID**
5. Application type: **Web application**
6. Authorized redirect URIs:
   - Local: `http://localhost:4000/api/auth/google/callback`
   - Production: `https://<your-api-domain>/api/auth/google/callback`
7. Copy the Client ID and Secret into your `.env`

---

## Deploy (Vercel for the API, Supabase for the database)

1. Import the repo in Vercel as its own project with root directory `grid-backend` (`vercel.json` routes everything to `api/index.js`).
2. In **Environment Variables**, add everything from your `.env` (DATABASE_URL, DIRECT_URL, JWT_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, FRONTEND_URL, BACKEND_URL).
3. Every push to `main` deploys the API.
4. **Migrations are applied by hand, before pushing code that needs them:** `npm run db:deploy` with the production `DATABASE_URL` / `DIRECT_URL`. (Never run tests against the production database; the test suite stubs the database.)

---

## API Routes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /api/auth/register | — | Create account |
| POST | /api/auth/login | — | Login with email/password |
| GET | /api/auth/google | — | Start Google OAuth flow |
| GET | /api/auth/google/callback | — | Google OAuth callback |
| POST | /api/auth/logout | ✓ | Clear auth cookie |
| GET | /api/auth/me | ✓ | Get current user |
| GET/PUT | /api/profile | ✓ | User profile details |
| GET/POST | /api/habits | ✓ | Habits CRUD |
| POST | /api/habits/:id/log | ✓ | Toggle habit completion |
| GET | /api/habits/logs | ✓ | Habit logs by date range |
| GET/PUT | /api/gym/split | ✓ | Gym split config |
| GET/POST | /api/gym/logs | ✓ | Workout logs |
| GET/POST | /api/finance/categories | ✓ | Budget categories |
| GET/POST | /api/finance/transactions | ✓ | Transactions |
| GET/POST | /api/calendar/events | ✓ | Calendar events |
| GET/POST | /api/projects | ✓ | Work projects |
| GET/PUT | /api/resume | ✓ | Resume data |
| GET/PUT | /api/planning/timetable, /tasks | ✓ | Weekly timetable and tasks |
| GET/POST/DELETE | /api/planning/study | ✓ | Study sessions |
| GET | /api/planning/plan-vs-actual | ✓ | Timetable vs study sessions |
| GET/POST/DELETE | /api/metrics, /api/metrics/:id/logs | ✓ | Typed metrics (built on the server, not yet used by the app) |
| GET/POST/PUT/DELETE | /api/runs | ✓ | Imported runs (list, detail, import, rename, delete) |
| GET/POST/PUT/DELETE | /api/nutrition/presets, /log, /water, /targets | ✓ | Meal presets, food log, water, plan |
| GET/PUT/DELETE | /api/progress/burn | ✓ | Calories burned (typed in by hand) |
