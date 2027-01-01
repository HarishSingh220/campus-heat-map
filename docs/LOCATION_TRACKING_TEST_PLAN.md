# Location tracking browser test matrix

Run these checks on the harish branch after applying the database migration to a development Supabase project.

## Setup

1. Start the Flask API from the backend directory.
2. Start Next.js from the frontend directory.
3. Sign in using a test account.
4. Open /location-debug over localhost or HTTPS.
5. Allow the browser to use location.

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
| Map visibility off | Leave campus-map visibility off in the profile | The location session remains private and contributes no map count |
| Map visibility on | Opt in, start a session, and use an in-campus location | A highlighted 36 m block and its count appear; no name or precise position appears |
| Singleton | Use one opted-in account in a block | The tile shows a count of one |
| Campus edge | Use a location just inside the campus boundary | Its block is counted, including at the campus edge |
| Map opt-out | Turn campus-map visibility off while tracking | The next map refresh removes that account from the aggregate |
| Network failure | Stop Flask during a session | Failed upload is visible; a later fresh position retries |
| Signed out | Sign out and revisit the page | Auth guard asks the user to sign in |

## Two-account security checks

1. Start tracking as account A.
2. Open a second browser profile and sign in as account B.
3. Call GET /api/location/me as account B.
4. Verify B sees no active session or fresh location belonging to A.
5. Attempt to stop A's session using B's token; expect 404.
6. Attempt to submit a heartbeat using A's session ID and B's token; expect 409.

## Database checks

From the repository root, run:

    supabase start
    supabase test db

The SQL tests cover table structure, PostGIS placement, RLS flags, grants,
policies, triggers, owner isolation, stale timestamps, stopped-session
reactivation, default-off campus-map opt-in, singleton counts and the campus
edge.

The backend pytest suite uses a local PostgREST fake. It verifies API authentication, request validation, session lifecycle, heartbeats, TTL, status isolation, preferences, and stop behavior. It does not replace running the SQL tests against Postgres.
