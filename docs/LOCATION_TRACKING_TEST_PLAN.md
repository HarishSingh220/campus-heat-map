# Location tracking test plan

This test plan covers the backend API and browser behavior on the `harish`
branch. The Docker-dependent local Supabase/pgTAP test suite is temporarily
removed; database integration tests are not part of the current automated
checks.

## Setup

1. Apply the committed Supabase migrations to a dedicated development project
   before testing against a real database.
2. Start the Flask API from the backend directory.
3. Start Next.js from the frontend directory.
4. Sign in using a test account.
5. Open `/location-debug` over localhost or HTTPS.
6. Allow the browser to use location.

## Automated checks

From `backend/`:

    python -m pytest -q

The backend pytest suite uses a local PostgREST fake. It verifies API
authentication, request validation, session lifecycle, heartbeats, TTL,
status isolation, preferences and stop behavior. It does not execute the SQL
migrations against PostgreSQL or replace database integration testing.

From `frontend/`:

    npm run lint
    npm run build

GitHub Actions currently runs backend pytest and frontend lint/build. It does
not start Docker or run Supabase database tests.

## Browser checks

| Scenario | Action | Expected result |
|---|---|---|
| Supported browser | Open the page in a browser with Geolocation API | Start button is available |
| Permission granted | Start a session | Browser position appears and heartbeat uploads succeed |
| Stationary device | Keep device still for at least 30 seconds | Periodic getCurrentPosition refresh keeps the 90-second heartbeat TTL alive |
| Movement | Move with a phone or simulate coordinates | Latest coordinates replace the prior row; no history is created |
| Permission denied | Deny browser location permission | Session is stopped and a clear error is displayed |
| Temporary GPS timeout | Simulate an unavailable position | Session remains active and later refreshes retry |
| Stop sharing | Click Stop sharing | Watcher and timers stop; server session is marked stopped and live row is deleted |
| Session expiry | Wait until the session expires | Browser stops tracking at the returned expiry time |
| Network failure | Stop Flask during a session | Failed upload is visible; a later fresh position retries |
| Signed out | Sign out and revisit the page | Auth guard asks the user to sign in |

## Two-account security checks

1. Start tracking as account A.
2. Open a second browser profile and sign in as account B.
3. Call `GET /api/location/me` as account B.
4. Verify B sees no active session or fresh location belonging to A.
5. Attempt to stop A's session using B's token; expect an authorization/not-found response.
6. Attempt to submit a heartbeat using A's session ID and B's token; expect a conflict response.

## Database verification status

The location migration and database-side security rules remain in
`supabase/migrations/`. Only the Docker-dependent pgTAP test files and CI job
were removed. For now, verify migrations and RLS manually in a dedicated
development Supabase project. Do not treat backend fake-client tests as proof
that the SQL migration, triggers or RLS policies have passed against Postgres.

The pgTAP tests and local Supabase CI job can be restored when Docker-based
database testing is available again.
