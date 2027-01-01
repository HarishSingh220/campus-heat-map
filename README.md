# Campus Heatmap — The Campus Chronicle

A campus heatmap and campus-events forum for NSUT. Students sign in with Google
(`@nsut.ac.in` only) or GitHub, follow campus events, comment and react, and keep
a public profile with a reputation score.

## Features

- **Campus newspaper home page** with the latest events and forum activity.
- **Events forum** — verified accounts can post events (name, description, host,
  society/committee, venue pin). Signed-in readers can comment and react with
  emojis; authors can delete their own topics and comments.
- **Profile** at `/profile` — display name, avatar, bio, joined date, reaction
  history and reputation.
- **Reputation** — `profiles.reputation` (`0`–`1,000,000`, default `0`), returned
  by `/api/me` and editable only through the admin copy desk.
- **OAuth-only accounts** — Google and GitHub sign-in only. Google sign-ups are
  restricted to `@nsut.ac.in`; email/password sign-up and sign-in are disabled.
- **Hidden admin copy desk** at `/copy-desk/<ADMIN_PANEL_KEY>` — search, inspect
  and edit every reader profile (display name, avatar, bio, verified flag,
  reputation). Protected by server-side URL key, allowlisted account, desk
  password and a short-lived admin token, with an audit log.
- **3D campus map** static assets in `frontend/public/nsut-3d-map/`.

## Stack

| Part | Where | Tech |
|---|---|---|
| Web | `frontend/` | Next.js 16 (App Router, TypeScript), Tailwind CSS v4, MapLibre GL JS |
| API | `backend/` | Flask, Supabase JWT verification, PostgREST, pydantic, Flask-Limiter |
| Database | `supabase/` | Postgres, RLS, Auth, SQL migrations |

Database tables, columns, constraints, functions, policies and migration order
are documented in [`supabase/SCHEMA.md`](supabase/SCHEMA.md).

## Repository layout

```text
frontend/     Next.js app (App Router), components, lib helpers
backend/      Flask API app factory, blueprints, tests
supabase/     SQL migrations, config and SCHEMA.md
.agents/      AI skills used by the project agents
.github/      GitHub Actions CI (backend pytest)
```

## Getting started

### 1. Environment files

Copy the examples and fill in values:

- `frontend/.env.local` from `frontend/.env.example`
- `backend/.env` from `backend/.env.example`

Only publishable/public keys belong in the browser. The browser never receives
`SUPABASE_SECRET_KEY`, `ADMIN_PANEL_KEY` or any other server-only secret. Root
`.env.example` documents the combined set of variables.

### 2. Database

Migrations live in `supabase/migrations/` and are applied in filename order
(use the Supabase SQL Editor, or link the project and run `supabase db push`).
Migrations
`20261230000005_reputation.sql` through `20261230000008_auth_data_layer.sql`
add reputation, the admin functions/audit log, provider/domain signup
restrictions and the data-layer identity guard.

In the hosted Supabase dashboard:

- Enable **Google** and **GitHub** providers and disable the **Email** provider.
- Remove or ban any pre-existing email/password or non-`@nsut.ac.in` Google
  accounts.
- Add the app's `/auth/callback` URLs to the allowed redirect URLs.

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
npm run lint
```

`NEXT_PUBLIC_API_URL` points at the Flask API (`http://localhost:5000`).
`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is optional: when set, the event location
picker uses Google Maps; when empty it falls back to MapLibre GL JS with
OpenStreetMap tiles and Nominatim search.

Styling is Tailwind CSS v4 utilities. Theme tokens live in
`frontend/app/globals.css`; repeated utility recipes are in
`frontend/lib/styles.ts`.

## Authentication (OAuth only)

OAuth is handled by Supabase Auth. The frontend only calls
`supabase.auth.signInWithOAuth({ provider: "google" | "github" })` and reuses
the Supabase session. No OAuth client secret is stored in the frontend.

1. In Google Cloud Console, create an OAuth 2.0 Web client with authorized
   redirect URI `https://<project-ref>.supabase.co/auth/v1/callback` and add
   your local/production origins under authorized JavaScript origins.
2. In GitHub → Developer settings → OAuth Apps, create an OAuth App with the
   same callback URL.
3. In Supabase → Authentication → Providers, enable **Google** and **GitHub**
   and paste each client ID and secret.
4. In Supabase → URL Configuration, add:
   - `http://localhost:3000/auth/callback`
   - `https://<production-origin>/auth/callback`

Sign-in and sign-up pages show only Google and GitHub buttons. New Google
accounts must use an `@nsut.ac.in` address; the rule is enforced in the
database trigger/RLS, the Flask API and the frontend callback. GitHub accounts
(including those without a public email) remain allowed. Email/password UI and
the Supabase Email provider are disabled.

## Admin copy desk

The admin panel is a server-gated route at `/copy-desk/<ADMIN_PANEL_KEY>`.
Any other or missing key returns the normal 404. The route sends `noindex`,
`Cache-Control: no-store`, `Referrer-Policy: no-referrer` and
`X-Frame-Options: DENY`, and is not linked from the site navigation.

Setup in `backend/.env` (server-only):

```env
ADMIN_EMAILS=you@nsut.ac.in,another-admin@example.com
ADMIN_PASSWORD_HASH=<werkzeug password hash>
ADMIN_SESSION_SECRET=<random 32+ character string>
ADMIN_SESSION_TTL=900
SUPABASE_SECRET_KEY=<server-only Supabase secret key>
```

Generate the password hash locally (never store the plaintext password):

```powershell
cd backend
.\.venv\Scripts\python.exe -c "from werkzeug.security import generate_password_hash; print(generate_password_hash('your-password'))"
```

Set the matching hidden URL key in `frontend/.env.local`:

```env
ADMIN_PANEL_KEY=<random 32+ character URL-safe string>
```

How it works: a signed-in OAuth account whose email is in `ADMIN_EMAILS` enters
the desk password on the hidden route. The API verifies the Werkzeug hash and
returns a short-lived HS256 admin token bound to the account; the UI stores it
in `sessionStorage` and sends it as `X-Admin-Token` on admin requests. Admin
database operations use server-side service-role RPCs (`admin_list_users`,
`admin_update_profile`) and write to `public.admin_audit_log`. Restart the
backend after changing env values.

## API overview

All endpoints except `GET /api/health` require
`Authorization: Bearer <supabase access token>`. Errors use
`{"error": {"code": "...", "message": "..."}}`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | public |
| GET, PATCH | `/api/me` | profile details (includes `reputation`) / update `display_name`, `avatar_url`, `bio` |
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
| GET | `/api/location/map-counts` | read coarse anonymous campus map counts |
| PUT | `/api/location/preferences` | independently update heatmap and campus-map visibility |
| POST | `/api/admin/session` | allowlisted account + desk password → short-lived admin token |
| GET | `/api/admin/users` | admin token required via `X-Admin-Token`; search/paginate readers |
| PATCH | `/api/admin/users/<id>` | admin token required; edit profile fields, verified flag, reputation |

Allowed reactions: 👍 ❤️ 😂 🎉 🔥 👀 😮 😢.

## Core 1 location tracking

Location tracking is opt-in and time-limited. The browser uses Geolocation API watch/refresh calls and sends authenticated heartbeats to Flask. The API stores one latest position per owner in PostGIS; it does not keep a permanent trail. Precise location is owner-only. A separate, default-off campus-map preference enables fresh locations to contribute anonymous counts in coarse 36 m blocks; names and exact positions are not returned. The tracking and aggregation migrations are in `supabase/migrations/`.

See `docs/LOCATION_TRACKING.md` and `docs/LOCATION_TRACKING_TEST_PLAN.md` for API and browser test instructions.

## Tests and CI

- Backend: `cd backend && python -m pytest -q` (uses local fakes; no Docker required).
- Frontend: `cd frontend && npm run lint` and `npm run build`.
- GitHub Actions workflow `.github/workflows/campusos-checks.yml` runs backend
  pytest and frontend lint/build on pushes to `main` or `harish`, and on pull
  requests targeting either branch.
- Docker-dependent local Supabase/pgTAP database tests are temporarily disabled.
  The database migrations remain in `supabase/migrations/`; SQL integration
  testing must currently be performed manually against a development database.

## License

See [`LICENSE`](LICENSE).
