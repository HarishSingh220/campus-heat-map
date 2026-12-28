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

Allowed reactions: 👍 ❤️ 😂 🎉 🔥 👀 😮 😢.

## Auth model

Supabase Auth (email + password). Flask verifies the Supabase access token against
the project JWKS, takes the user ID only from the verified token, and calls
PostgREST with the user's own token so Row Level Security applies. The forum is
visible to signed-in users only; the `anon` role has no table access.

## Deployment notes

- Run the API with gunicorn, never `run.py`/Flask debug mode.
- Rate limiting uses in-process memory storage, which is per worker; use a shared
  store (e.g. Redis) when running multiple workers.
- JWKS is cached in-process with a short timeout; keep server clocks synced.
- To enable Google Maps, add a browser-restricted `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
  with Maps JavaScript API, Places API and Geocoding API enabled.
