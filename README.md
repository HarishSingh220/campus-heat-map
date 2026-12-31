# Campus Heatmap — The Campus Chronicle

A campus heatmap app with a campus-events forum. Verified accounts can post events
(name, description, host, hosting society/committee, venue pin). Every signed-in
reader can comment and react with emojis; each user has a `/me` page with profile
details and the posts they reacted to.

## Stack

| Part | Where | Tech |
|---|---|---|
| Web | `frontend/` | Next.js 16 (App Router, TypeScript), Tailwind v4, MapLibre GL JS |
| API | `backend/` | Flask, Supabase JWT verification (JWKS), PostgREST, pydantic |
| Database | `supabase/` | Postgres 17, RLS, auth trigger, SQL migrations |

Database tables, columns, constraints, functions and RLS are documented in
[`supabase/SCHEMA.md`](supabase/SCHEMA.md).

## Setup

### 1. Environment files

Copy the examples and fill in values:

- `frontend/.env.local` from `frontend/.env.example`
- `backend/.env` from `backend/.env.example`

Only publishable/public keys belong in the frontend. The browser never receives a
Supabase secret key or database password. Keep `.env` files out of git.

### 2. Database

Migrations live in `supabase/migrations/` and are applied in filename order:

```powershell
cd backend
$env:PGPASSWORD = "<database password>"   # never commit this
# from repo root with the Supabase CLI:
supabase db push --remote "postgresql://postgres:<url-encoded-password>@db.<project-ref>.supabase.co:5432/postgres"
```

Or paste each migration file into the Supabase SQL Editor in order.

To let someone create forum topics, mark their profile verified (SQL Editor or
service role — never from the browser):

```sql
update public.profiles
set is_verified = true
where id = (select id from auth.users where email = 'person@example.edu');
```

### 3. Backend (Flask API)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py          # http://localhost:5000
.\.venv\Scripts\python.exe -m pytest -q    # unit tests (no network)
```

### 4. Frontend (Next.js)

```powershell
cd frontend
npm install
npm run dev                                 # http://localhost:3000
```

`NEXT_PUBLIC_API_URL` points at the Flask API (`http://localhost:5000`).
`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is optional: when set, the event location picker
uses Google Maps (Places + Geocoder); when empty it falls back to MapLibre GL JS
with OpenStreetMap tiles and Nominatim search.

Styling is Tailwind CSS v4 utilities. Theme tokens (palette, fonts, shadows, the
sheet animation and the `desk:` 900px breakpoint) live in
`frontend/app/globals.css`; repeated utility recipes (buttons, fields, chips,
page padding) are readable constants in `frontend/lib/styles.ts`; components put
the utilities straight in JSX. Only base document defaults, MapLibre control
overrides and the reduced-motion safety net remain as plain CSS.

### 5. Social sign-in (Google and GitHub OAuth)

OAuth is handled by Supabase Auth; the frontend only calls
`supabase.auth.signInWithOAuth({ provider: "google" | "github" })` and reuses the
existing Supabase session. No OAuth client secret or extra frontend environment
variable is needed — the client ID and secret are stored only in the Supabase
Dashboard.

1. In Google Cloud Console (APIs & Services → Credentials), create an OAuth 2.0
   Web client. Add this **Authorized redirect URI**:
   `https://<project-ref>.supabase.co/auth/v1/callback`. Add your local
   (`http://localhost:3000`) and production origins under **Authorized
   JavaScript origins**.
2. In GitHub (Settings → Developer settings → OAuth Apps), create an OAuth App
   with the same **Authorization callback URL**:
   `https://<project-ref>.supabase.co/auth/v1/callback`
3. In the Supabase Dashboard → Authentication → Sign In / Providers, enable
   **Google** and **GitHub** and paste each provider's client ID and secret.
4. In Supabase → Authentication → URL Configuration, add these **Redirect URLs**
   (the app redirects OAuth callbacks to `/auth/callback`):
   - `http://localhost:3000/auth/callback`
   - `https://<your-production-origin>/auth/callback`

   Set the Site URL to the production origin. OAuth metadata (name, avatar) is
   copied into new `public.profiles` rows by migration
   `supabase/migrations/20261228000004_oauth_profile_metadata.sql`, so apply the
   migrations before testing sign-in. OAuth accounts start with
   `is_verified = false`, exactly like email sign-ups.

## API overview

All endpoints except `GET /api/health` require `Authorization: Bearer <supabase access token>`.
Errors use `{"error": {"code": "...", "message": "..."}}`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | public |
| GET, PATCH | `/api/me` | profile details / update display_name, avatar_url, bio |
| GET | `/api/me/reactions` | topics the caller reacted to (`limit`, `offset`) |
| GET | `/api/forum/topics` | list topics (`limit`, `offset`) |
| POST | `/api/forum/topics` | verified accounts only; event + venue location |
| GET, DELETE | `/api/forum/topics/<id>` | detail + comments / delete own topic |
| POST | `/api/forum/topics/<id>/comments` | comment on a topic |
| DELETE | `/api/forum/comments/<id>` | delete own comment |
| PUT, DELETE | `/api/forum/topics/<id>/reactions/<emoji>` | add / remove emoji reaction |
| GET, POST | `/api/location/requests` | list incoming/outgoing requests or create a request |
| POST | `/api/location/requests/<id>/approve` | target user approves and supplies lat/lng |
| POST | `/api/location/requests/<id>/deny` | target user denies the request |
| GET | `/api/location/requests/<id>/location` | requester reads an approved lat/lng |
| GET | `/api/location/me` | own location session and preference status |
| POST | `/api/location/sessions` | start a time-limited location session |
| PUT | `/api/location/heartbeat` | upload the latest browser position |
| DELETE | `/api/location/sessions/<id>` | stop a location session and clear its current position |
| PUT | `/api/location/preferences` | update anonymous heatmap participation preference |

Allowed reactions: 👍 ❤️ 😂 🎉 🔥 👀 😮 😢.

## Core 1 location tracking

Location tracking is opt-in and time-limited. The browser uses Geolocation API watch/refresh calls and sends authenticated heartbeats to Flask. The API stores one latest position per owner in PostGIS; it does not keep a permanent trail. Precise location is currently owner-only. The migration is in supabase/migrations/20261230000001_location_tracking.sql.

See docs/LOCATION_TRACKING.md and docs/LOCATION_TRACKING_TEST_PLAN.md for API and browser test instructions.

## Testing

Backend tests: cd backend && python -m pytest -q.

Database tests: supabase start followed by supabase test db from the repository root. The pgTAP tests are in supabase/tests/ and run inside rollback transactions.

Frontend CI checks run ESLint and a production build. Browser-specific geolocation behavior is covered by the manual matrix in docs/LOCATION_TRACKING_TEST_PLAN.md.

## Auth model

Supabase Auth (email + password, Google OAuth and GitHub OAuth). Flask verifies the
Supabase access token against the project JWKS, takes the user ID only from the
verified token, and calls PostgREST with the user's own token so Row Level
Security applies. OAuth sessions return through the frontend `/auth/callback` page
and use the same access tokens and API endpoints as password sign-ins; the OAuth
flow only runs in the browser with the publishable key. New OAuth profiles take
their display name and https avatar from provider metadata (never from the email
address) and remain unverified until a moderator marks them verified. The forum is
visible to signed-in users only; the `anon` role has no table access.

## Deployment notes

- Run the API with gunicorn, never `run.py`/Flask debug mode.
- Rate limiting uses in-process memory storage, which is per worker; use a shared
  store (e.g. Redis) when running multiple workers.
- JWKS is cached in-process with a short timeout; keep server clocks synced.
- To enable Google Maps, add a browser-restricted `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
  with Maps JavaScript API, Places API and Geocoding API enabled.
